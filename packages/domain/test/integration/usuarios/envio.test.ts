import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  convidarUsuario,
  revogarConvite,
  enviarConvite,
  listarUsuarios,
  ErroEnvioPassageiro,
  CTX_SISTEMA,
} from '../../../src/index.ts';
import {
  emailFalso,
  novaPessoa,
  novoPapel,
  novoTenant,
  tiposDeEvento,
  tokenDoEmail,
  URL_PAINEL,
  type EmailFalso,
  type TenantDeTeste,
} from './apoio.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const cliente = db.cliente(CTX_SISTEMA);
let relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));

let a: TenantDeTeste;
let b: TenantDeTeste;
let email: EmailFalso;
let conviteId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
  email = emailFalso();
  a = await novoTenant(db, 'Alfa');
  b = await novoTenant(db, 'Beta');
  const papelId = await novoPapel(db, a.tenantId, 'Atendente', ['conversas.responder']);
  const r = await convidarUsuario(db, a.admin, { tenantId: a.tenantId, email: 'nova@alfa.test', papelId }, relogio);
  assert.ok(r.ok);
  conviteId = r.conviteId;
});
after(async () => {
  await pool.end();
  await db.fechar();
});

const enviar = () => enviarConvite(db, conviteId, { email, urlPainel: URL_PAINEL, relogio });
const gravado = () => cliente.convites.findUniqueOrThrow({ where: { id: conviteId } });
const hash = (token: string) => createHash('sha256').update(token).digest('base64url');

test('o envio gera o token, grava só o hash dele e manda o link para o e-mail do convite', async () => {
  assert.deepEqual(await enviar(), { resultado: 'enviado' });

  assert.equal(email.enviados.length, 1);
  const mensagem = email.enviados[0]!;
  assert.equal(mensagem.para, 'nova@alfa.test');
  assert.match(mensagem.texto, /Alfa/);
  const token = tokenDoEmail(mensagem);
  // 32 bytes em base64url.
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  const convite = await gravado();
  assert.equal(convite.tokenHash, hash(token));
  assert.notEqual(convite.tokenHash, token);
  assert.deepEqual(
    [convite.expiraEm, convite.enviadoEm, convite.envios, convite.falhaEnvio],
    [new Date('2026-12-04T12:00:00Z'), relogio.agora(), 1, null],
  );
  assert.ok((await tiposDeEvento(db)).includes('convite_enviado'));
  // O token não fica em nenhum evento.
  const eventos = await cliente.eventos.findMany();
  assert.ok(!JSON.stringify(eventos).includes(token));
});

test('cada envio troca o token: o do e-mail anterior deixa de valer', async () => {
  await enviar();
  const primeiro = tokenDoEmail(email.enviados[0]!);
  relogio.avancar(3_600_000);

  await enviar();

  const segundo = tokenDoEmail(email.enviados[1]!);
  assert.notEqual(segundo, primeiro);
  const convite = await gravado();
  assert.equal(convite.tokenHash, hash(segundo));
  assert.deepEqual([convite.envios, convite.expiraEm], [2, new Date('2026-12-04T13:00:00Z')]);
});

test('convite revogado, ou que não existe, não gera e-mail', async () => {
  await revogarConvite(db, a.admin, { tenantId: a.tenantId, conviteId }, relogio);

  assert.deepEqual(await enviar(), { resultado: 'ignorado' });
  assert.deepEqual(
    await enviarConvite(db, '00000000-0000-7000-8000-000000000000', { email, urlPainel: URL_PAINEL, relogio }),
    { resultado: 'ignorado' },
  );
  assert.equal(email.enviados.length, 0);
  assert.equal((await gravado()).tokenHash, null);
});

test('convite que já chegou ao máximo de envios não gera outro e-mail', async () => {
  await cliente.convites.update({ where: { id: conviteId }, data: { envios: 5 } });
  assert.deepEqual(await enviar(), { resultado: 'ignorado' });
  assert.equal(email.enviados.length, 0);
});

test('e-mail que já é de algum tenant não recebe convite, e a lista de quem convidou não mostra diferença', async () => {
  await novaPessoa(db, b.tenantId, b.papelAdminId, 'nova@alfa.test');

  assert.deepEqual(await enviar(), { resultado: 'nao_enviado' });

  assert.equal(email.enviados.length, 0);
  const convite = await gravado();
  assert.deepEqual(
    [convite.status, convite.tokenHash, convite.enviadoEm, convite.envios, convite.falhaEnvio],
    ['pendente', null, relogio.agora(), 1, null],
  );
  assert.ok((await tiposDeEvento(db)).includes('convite_nao_enviado'));

  // Na lista de quem convidou, ele é igual a um convite enviado de verdade no mesmo instante.
  const outro = await convidarUsuario(
    db,
    a.admin,
    { tenantId: a.tenantId, email: 'livre@alfa.test', papelId: convite.roleId! },
    relogio,
  );
  assert.ok(outro.ok);
  await enviarConvite(db, outro.conviteId, { email, urlPainel: URL_PAINEL, relogio });
  const lista = await listarUsuarios(db, a.admin, a.tenantId, relogio);
  assert.ok(lista.ok);
  const semIdentidade = lista.convites.map(({ id: _id, email: _email, ...resto }) => resto);
  assert.equal(semIdentidade.length, 2);
  assert.deepEqual(semIdentidade[0], semIdentidade[1]);
});

test('recusa definitiva do provedor fica gravada no convite', async () => {
  email.proximo = { status: 'falhou', codigoErro: 'destinatario_invalido' };

  assert.deepEqual(await enviar(), { resultado: 'falhou' });

  const convite = await gravado();
  assert.deepEqual([convite.falhaEnvio, convite.envios, convite.enviadoEm], ['destinatario_invalido', 0, null]);
  assert.ok((await tiposDeEvento(db)).includes('convite_envio_falhou'));
});

test('falha passageira do provedor lança, para a fila tentar de novo, e não conta como envio', async () => {
  email.proximo = { status: 'repetir', codigoErro: 'limite_do_provedor', esperaMinimaMs: 2000 };

  await assert.rejects(enviar(), ErroEnvioPassageiro);

  assert.deepEqual([(await gravado()).envios, (await gravado()).enviadoEm], [0, null]);
  // A tentativa seguinte envia, com um token novo.
  assert.deepEqual(await enviar(), { resultado: 'enviado' });
  assert.equal((await gravado()).tokenHash, hash(tokenDoEmail(email.enviados[0]!)));
});

test('na última tentativa da fila, a falha passageira fica gravada em vez de lançar', async () => {
  email.proximo = { status: 'repetir', codigoErro: 'sem_resposta' };

  const r = await enviarConvite(db, conviteId, { email, urlPainel: URL_PAINEL, relogio, ultimaTentativa: true });

  assert.deepEqual(r, { resultado: 'falhou' });
  assert.equal((await gravado()).falhaEnvio, 'sem_resposta');
});

test('o link sai da URL configurada, sem barra dobrada', async () => {
  await enviarConvite(db, conviteId, { email, urlPainel: `${URL_PAINEL}/`, relogio });
  assert.match(email.enviados[0]!.texto, /https:\/\/painel\.thrust\.test\/convite#/);
});
