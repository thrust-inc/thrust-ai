import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  criarAcesso,
  relogioFixo,
  convidarUsuario,
  revogarConvite,
  enviarConvite,
  consultarConvite,
  aceitarConvite,
  resolverCtxUsuario,
  CTX_SISTEMA,
} from '../../../src/index.ts';
import { SEGREDO, URL_BASE, cookieDe, entrar, headersComCookie } from '../acesso/apoio.ts';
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
const db = criarDb(novoPool(10));
const cliente = db.cliente(CTX_SISTEMA);
let relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));

const EMAIL = 'nova@alfa.test';
const SENHA = 'uma-senha-bem-comprida';
const INVALIDO = { ok: false, codigo: 'convite_invalido' };

let a: TenantDeTeste;
let b: TenantDeTeste;
let email: EmailFalso;
let papelId: string;
let conviteId: string;
let token: string;

/** Convida e envia, devolvendo o token que chegou no e-mail. */
async function convidarEEnviar(t: TenantDeTeste, papel: string, para: string) {
  const r = await convidarUsuario(db, t.admin, { tenantId: t.tenantId, email: para, papelId: papel }, relogio);
  assert.ok(r.ok);
  await enviarConvite(db, r.conviteId, { email, urlPainel: URL_PAINEL, relogio });
  return { conviteId: r.conviteId, token: tokenDoEmail(email.enviados.at(-1)!) };
}

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
  email = emailFalso();
  a = await novoTenant(db, 'Alfa');
  b = await novoTenant(db, 'Beta');
  papelId = await novoPapel(db, a.tenantId, 'Atendente', ['conversas.responder']);
  ({ conviteId, token } = await convidarEEnviar(a, papelId, EMAIL));
});
after(async () => {
  await pool.end();
  await db.fechar();
});

const aceitar = (t = token, senha = SENHA, nome = 'Nova Pessoa') =>
  aceitarConvite(db, { token: t, nome, senha }, relogio);
const gravado = () => cliente.convites.findUniqueOrThrow({ where: { id: conviteId } });

test('consultar mostra o e-mail e o tenant do convite, e não gasta o token', async () => {
  const esperado = { ok: true, email: EMAIL, tenant: 'Alfa', nome: null };
  assert.deepEqual(await consultarConvite(db, token, relogio), esperado);
  assert.deepEqual(await consultarConvite(db, token, relogio), esperado);
  assert.equal((await gravado()).status, 'pendente');
});

test('aceitar cria o usuário com a senha, o vínculo com o papel do convite, e o login passa a funcionar', async () => {
  assert.deepEqual(await aceitar(), { ok: true });

  const usuario = await cliente.users.findUniqueOrThrow({ where: { email: EMAIL } });
  assert.deepEqual([usuario.nome, usuario.emailVerificado], ['Nova Pessoa', true]);
  const ctx = await resolverCtxUsuario(db, usuario.id);
  assert.deepEqual([ctx.tenantId, ctx.permissoes], [a.tenantId, ['conversas.responder']]);
  const convite = await gravado();
  assert.deepEqual(
    [convite.status, convite.tokenHash, convite.aceitoPorUserId, convite.aceitoEm],
    ['aceito', null, usuario.id, relogio.agora()],
  );

  const acesso = criarAcesso(db, { segredo: SEGREDO, urlBase: URL_BASE }, relogio);
  const resposta = await entrar(acesso, EMAIL, SENHA);
  assert.equal(resposta.status, 200);
  const sessao = await acesso.sessao(headersComCookie(cookieDe(resposta)));
  assert.equal(sessao?.ctx.tenantId, a.tenantId);

  const tipos = await tiposDeEvento(db);
  assert.ok(tipos.includes('convite_aceito') && tipos.includes('usuario_criado'));
  const eventos = JSON.stringify(await cliente.eventos.findMany());
  assert.ok(!eventos.includes(SENHA) && !eventos.includes(token));
});

test('o token vale uma vez só', async () => {
  await aceitar();
  assert.deepEqual(await aceitar(), INVALIDO);
  assert.deepEqual(await consultarConvite(db, token, relogio), INVALIDO);
});

test('token malformado, desconhecido, expirado ou de convite revogado têm a mesma resposta', async () => {
  const desconhecido = 'A'.repeat(43);
  for (const t of ['', 'curto', `${token}x`, desconhecido, { $ne: null } as unknown as string]) {
    assert.deepEqual(await consultarConvite(db, t, relogio), INVALIDO);
    assert.deepEqual(await aceitar(t), INVALIDO);
  }

  relogio.avancar(72 * 3_600_000);
  assert.deepEqual(await consultarConvite(db, token, relogio), INVALIDO);
  assert.deepEqual(await aceitar(), INVALIDO);

  relogio.avancar(-1000);
  assert.ok((await consultarConvite(db, token, relogio)).ok);
  await revogarConvite(db, a.admin, { tenantId: a.tenantId, conviteId }, relogio);
  assert.deepEqual(await consultarConvite(db, token, relogio), INVALIDO);
  assert.deepEqual(await aceitar(), INVALIDO);
  assert.equal(await cliente.users.count({ where: { email: EMAIL } }), 0);
});

test('depois de um reenvio, o token do e-mail anterior não vale mais', async () => {
  relogio.avancar(120_000);
  await enviarConvite(db, conviteId, { email, urlPainel: URL_PAINEL, relogio });
  const novo = tokenDoEmail(email.enviados.at(-1)!);

  assert.deepEqual(await aceitar(token), INVALIDO);
  assert.deepEqual(await aceitar(novo), { ok: true });
});

test('senha fora da política e nome inválido são recusados sem gastar o convite', async () => {
  assert.deepEqual(await aceitar(token, 'curta'), { ok: false, codigo: 'senha_invalida' });
  assert.deepEqual(await aceitar(token, 'x'.repeat(129)), { ok: false, codigo: 'senha_invalida' });
  assert.deepEqual(await aceitar(token, SENHA, '   '), { ok: false, codigo: 'nome_invalido' });
  assert.deepEqual(await aceitar(token, SENHA, 'x'.repeat(121)), { ok: false, codigo: 'nome_invalido' });

  assert.equal((await gravado()).status, 'pendente');
  assert.deepEqual(await aceitar(), { ok: true });
});

test('dois aceites ao mesmo tempo criam um usuário só', async () => {
  const respostas = await Promise.all([aceitar(), aceitar(), aceitar()]);

  assert.equal(respostas.filter((r) => r.ok).length, 1);
  assert.equal(await cliente.users.count({ where: { email: EMAIL } }), 1);
  assert.equal(await cliente.tenantUsers.count({ where: { user: { email: EMAIL } } }), 1);
});

test('quem já tinha conta e ficou sem tenant volta com senha nova e sem as sessões antigas', async () => {
  const antiga = await cliente.users.create({ data: { nome: 'Nome Antigo', email: 'volta@alfa.test' } });
  await cliente.contas.create({
    data: { userId: antiga.id, contaId: antiga.id, provedorId: 'credential', senha: 'hash-antigo' },
  });
  await cliente.sessoes.create({
    data: { userId: antiga.id, token: 'sessao-antiga', expiraEm: new Date('2027-01-01T00:00:00Z') },
  });
  const convite = await convidarEEnviar(a, papelId, 'volta@alfa.test');

  assert.deepEqual(await aceitar(convite.token), { ok: true });

  assert.equal(await cliente.users.count({ where: { email: 'volta@alfa.test' } }), 1);
  assert.equal((await cliente.users.findUniqueOrThrow({ where: { id: antiga.id } })).nome, 'Nova Pessoa');
  assert.equal(await cliente.sessoes.count({ where: { userId: antiga.id } }), 0);
  const conta = await cliente.contas.findFirstOrThrow({ where: { userId: antiga.id } });
  assert.notEqual(conta.senha, 'hash-antigo');
  assert.equal((await resolverCtxUsuario(db, antiga.id)).tenantId, a.tenantId);
  assert.ok((await tiposDeEvento(db)).includes('usuario_vinculado'));
});

test('se o e-mail entrou em outro tenant antes do aceite, o convite não vale', async () => {
  await novaPessoa(db, b.tenantId, b.papelAdminId, EMAIL);

  assert.deepEqual(await aceitar(), INVALIDO);

  assert.equal(await cliente.tenantUsers.count({ where: { user: { email: EMAIL } } }), 1);
  assert.equal((await gravado()).status, 'pendente');
});

test('o aceite revoga os convites pendentes do mesmo e-mail em outros tenants', async () => {
  const daBeta = await novoPapel(db, b.tenantId, 'Atendente', []);
  const outro = await convidarEEnviar(b, daBeta, EMAIL);

  assert.deepEqual(await aceitar(), { ok: true });

  const naBeta = await cliente.convites.findUniqueOrThrow({ where: { id: outro.conviteId } });
  assert.deepEqual([naBeta.status, naBeta.tokenHash], ['revogado', null]);
  assert.deepEqual(await aceitar(outro.token), INVALIDO);
});

test('convite que ficou sem papel não é aceito', async () => {
  await cliente.convites.update({ where: { id: conviteId }, data: { roleId: null } });
  assert.deepEqual(await consultarConvite(db, token, relogio), INVALIDO);
  assert.deepEqual(await aceitar(), INVALIDO);
  assert.equal(await cliente.users.count({ where: { email: EMAIL } }), 0);
});
