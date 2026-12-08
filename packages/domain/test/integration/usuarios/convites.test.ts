import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  convidarUsuario,
  reenviarConvite,
  revogarConvite,
  ErroSemPermissao,
  CTX_SISTEMA,
  type CtxUsuario,
} from '../../../src/index.ts';
import {
  ctxThrust,
  jobsDeConvite,
  novaPessoa,
  novoPapel,
  novoTenant,
  tiposDeEvento,
  type TenantDeTeste,
} from './apoio.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const cliente = db.cliente(CTX_SISTEMA);
let relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));

let thrust: CtxUsuario;
let a: TenantDeTeste;
let b: TenantDeTeste;
let atendenteA: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
  thrust = await ctxThrust(db, relogio);
  a = await novoTenant(db, 'Alfa');
  b = await novoTenant(db, 'Beta');
  atendenteA = await novoPapel(db, a.tenantId, 'Atendente', ['conversas.responder']);
});
after(async () => {
  await pool.end();
  await db.fechar();
});

const convite = (email: string, papelId = atendenteA) => ({ tenantId: a.tenantId, email, papelId });
const naoEncontrado = { ok: false, codigo: 'nao_encontrado' };

test('o admin convida: o convite fica pendente, sem token, e o envio entra na fila na mesma transação', async () => {
  const r = await convidarUsuario(db, a.admin, { ...convite('  Nova@Alfa.Test '), nome: ' Nova Pessoa ' }, relogio);

  assert.ok(r.ok);
  const gravado = await cliente.convites.findUniqueOrThrow({ where: { id: r.conviteId } });
  assert.deepEqual(
    [gravado.tenantId, gravado.roleId, gravado.email, gravado.nome, gravado.status, gravado.convidadoPorUserId],
    [a.tenantId, atendenteA, 'nova@alfa.test', 'Nova Pessoa', 'pendente', a.admin.userId],
  );
  assert.deepEqual([gravado.tokenHash, gravado.expiraEm, gravado.envios], [null, null, 0]);
  assert.deepEqual(await jobsDeConvite(db), [{ conviteId: r.conviteId, key: `convite:${r.conviteId}` }]);
  assert.equal(await cliente.users.count({ where: { email: 'nova@alfa.test' } }), 0);
  assert.ok((await tiposDeEvento(db)).includes('convite_criado'));
});

test('o papel do convite tem de ser do tenant do convite', async () => {
  const daBeta = await novoPapel(db, b.tenantId, 'Atendente', ['conversas.responder']);
  const sistema = await cliente.roles.findFirstOrThrow({ where: { tenantId: null } });

  for (const papelId of [daBeta, b.papelAdminId, sistema.id]) {
    assert.deepEqual(await convidarUsuario(db, a.admin, convite('x@alfa.test', papelId), relogio), {
      ok: false,
      codigo: 'papel_invalido',
    });
    // Nem a Thrust põe papel do sistema ou de outro tenant num tenant de cliente.
    assert.deepEqual(await convidarUsuario(db, thrust, convite('x@alfa.test', papelId), relogio), {
      ok: false,
      codigo: 'papel_invalido',
    });
  }
  assert.equal(await cliente.convites.count(), 0);
});

test('quem gere usuários sem ser administrador não convida ninguém como administrador', async () => {
  const gestorId = await novoPapel(db, a.tenantId, 'Gestor', ['usuarios.gerir', 'conversas.responder']);
  const gestor = await novaPessoa(db, a.tenantId, gestorId, 'gestor@alfa.test');
  const forteId = await novoPapel(db, a.tenantId, 'Forte', ['papeis.gerir']);

  for (const papelId of [a.papelAdminId, forteId]) {
    assert.deepEqual(await convidarUsuario(db, gestor, convite('x@alfa.test', papelId), relogio), {
      ok: false,
      codigo: 'permissao_excedente',
    });
  }
  assert.ok((await convidarUsuario(db, gestor, convite('x@alfa.test', atendenteA), relogio)).ok);
});

test('quem gere usuários sem ser administrador não revoga nem rebaixa o convite de um administrador', async () => {
  const gestorId = await novoPapel(db, a.tenantId, 'Gestor', ['usuarios.gerir', 'conversas.responder']);
  const gestor = await novaPessoa(db, a.tenantId, gestorId, 'gestor@alfa.test');
  const doAdmin = await convidarUsuario(db, a.admin, convite('chefe@alfa.test', a.papelAdminId), relogio);
  assert.ok(doAdmin.ok);
  const conviteId: string = doAdmin.conviteId;
  const excedente = { ok: false, codigo: 'permissao_excedente' };

  assert.deepEqual(await revogarConvite(db, gestor, { tenantId: a.tenantId, conviteId }, relogio), excedente);
  // Convidar de novo o mesmo e-mail com um papel menor trocaria o papel do convite pendente.
  assert.deepEqual(await convidarUsuario(db, gestor, convite('chefe@alfa.test', atendenteA), relogio), excedente);

  const gravado = await cliente.convites.findUniqueOrThrow({ where: { id: conviteId } });
  assert.deepEqual([gravado.status, gravado.roleId], ['pendente', a.papelAdminId]);
});

test('e-mail inválido e nome inválido são recusados', async () => {
  for (const email of ['', 'sem-arroba', 'a@b', 'a b@c.test', `${'x'.repeat(250)}@c.test`]) {
    assert.deepEqual(await convidarUsuario(db, a.admin, convite(email), relogio), {
      ok: false,
      codigo: 'email_invalido',
    });
  }
  assert.deepEqual(await convidarUsuario(db, a.admin, { ...convite('x@alfa.test'), nome: 'x'.repeat(121) }, relogio), {
    ok: false,
    codigo: 'nome_invalido',
  });
});

test('quem já é do tenant não é convidado de novo', async () => {
  await novaPessoa(db, a.tenantId, atendenteA, 'ja@alfa.test');
  assert.deepEqual(await convidarUsuario(db, a.admin, convite('JA@alfa.test'), relogio), {
    ok: false,
    codigo: 'ja_e_usuario',
  });
});

test('e-mail de outro tenant: o admin do tenant recebe a mesma resposta de um convite comum, e a Thrust o erro', async () => {
  await novaPessoa(db, b.tenantId, b.papelAdminId, 'pessoa@beta.test');

  const r = await convidarUsuario(db, a.admin, convite('pessoa@beta.test'), relogio);

  assert.ok(r.ok);
  assert.deepEqual(Object.keys(r).sort(), ['conviteId', 'ok']);
  assert.equal((await jobsDeConvite(db)).length, 1);
  assert.deepEqual(await convidarUsuario(db, thrust, convite('pessoa@beta.test'), relogio), {
    ok: false,
    codigo: 'email_em_outro_tenant',
  });
});

test('convidar de novo o mesmo e-mail reaproveita o convite pendente e troca o papel', async () => {
  const outroPapel = await novoPapel(db, a.tenantId, 'Leitor', ['alertas.ver']);
  const primeiro = await convidarUsuario(db, a.admin, convite('nova@alfa.test'), relogio);
  relogio.avancar(120_000);

  const segundo = await convidarUsuario(db, a.admin, convite('nova@alfa.test', outroPapel), relogio);

  assert.ok(primeiro.ok && segundo.ok);
  assert.equal(segundo.conviteId, primeiro.conviteId);
  assert.equal(await cliente.convites.count(), 1);
  assert.equal((await cliente.convites.findFirstOrThrow()).roleId, outroPapel);
  // O job tem chave: o segundo pedido substitui o primeiro, sem dois envios na fila.
  assert.equal((await jobsDeConvite(db)).length, 1);
});

test('o mesmo e-mail pode ter convite pendente em dois tenants', async () => {
  const daBeta = await novoPapel(db, b.tenantId, 'Atendente', []);
  assert.ok((await convidarUsuario(db, a.admin, convite('nova@x.test'), relogio)).ok);
  assert.ok(
    (await convidarUsuario(db, b.admin, { tenantId: b.tenantId, email: 'nova@x.test', papelId: daBeta }, relogio)).ok,
  );
});

test('reenviar põe o envio na fila de novo, com 60 s entre um e outro e 5 envios no máximo', async () => {
  const r = await convidarUsuario(db, a.admin, convite('nova@alfa.test'), relogio);
  assert.ok(r.ok);
  const alvo = { tenantId: a.tenantId, conviteId: r.conviteId };
  await pool.query(`DELETE FROM graphile_worker._private_jobs`);
  await cliente.convites.update({ where: { id: r.conviteId }, data: { envios: 1, enviadoEm: relogio.agora() } });

  relogio.avancar(59_000);
  assert.deepEqual(await reenviarConvite(db, a.admin, alvo, relogio), { ok: false, codigo: 'aguarde_reenvio' });
  relogio.avancar(1_000);
  assert.deepEqual(await reenviarConvite(db, a.admin, alvo, relogio), { ok: true });
  assert.equal((await jobsDeConvite(db)).length, 1);
  assert.ok((await tiposDeEvento(db)).includes('convite_reenviado'));

  await cliente.convites.update({ where: { id: r.conviteId }, data: { envios: 5 } });
  relogio.avancar(3_600_000);
  assert.deepEqual(await reenviarConvite(db, a.admin, alvo, relogio), { ok: false, codigo: 'limite_de_envios' });
});

test('revogar encerra o convite e apaga o hash do token', async () => {
  const r = await convidarUsuario(db, a.admin, convite('nova@alfa.test'), relogio);
  assert.ok(r.ok);
  const alvo = { tenantId: a.tenantId, conviteId: r.conviteId };
  await cliente.convites.update({ where: { id: r.conviteId }, data: { tokenHash: 'h' } });

  assert.deepEqual(await revogarConvite(db, a.admin, alvo, relogio), { ok: true });

  const gravado = await cliente.convites.findUniqueOrThrow({ where: { id: r.conviteId } });
  assert.deepEqual(
    [gravado.status, gravado.tokenHash, gravado.revogadoPorUserId, gravado.revogadoEm],
    ['revogado', null, a.admin.userId, relogio.agora()],
  );
  assert.deepEqual(await revogarConvite(db, a.admin, alvo, relogio), naoEncontrado);
  assert.deepEqual(await reenviarConvite(db, a.admin, alvo, relogio), naoEncontrado);
  assert.ok((await tiposDeEvento(db)).includes('convite_revogado'));
  // Depois de revogado, o mesmo e-mail pode ser convidado outra vez, num convite novo.
  const novo = await convidarUsuario(db, a.admin, convite('nova@alfa.test'), relogio);
  assert.ok(novo.ok && novo.conviteId !== r.conviteId);
});

test('são 30 convites por hora por pessoa', async () => {
  for (let i = 1; i <= 30; i++) {
    assert.ok((await convidarUsuario(db, a.admin, convite(`p${i}@alfa.test`), relogio)).ok, `convite ${i}`);
  }
  assert.deepEqual(await convidarUsuario(db, a.admin, convite('p31@alfa.test'), relogio), {
    ok: false,
    codigo: 'limite_de_convites',
  });
  relogio.avancar(3_600_000);
  assert.ok((await convidarUsuario(db, a.admin, convite('p31@alfa.test'), relogio)).ok);
});

test('sem usuarios.gerir não se convida, reenvia nem revoga', async () => {
  const pessoa = await novaPessoa(db, a.tenantId, atendenteA, 'p@alfa.test');
  const alvo = { tenantId: a.tenantId, conviteId: '00000000-0000-7000-8000-000000000000' };

  await assert.rejects(convidarUsuario(db, pessoa, convite('x@alfa.test'), relogio), ErroSemPermissao);
  await assert.rejects(reenviarConvite(db, pessoa, alvo, relogio), ErroSemPermissao);
  await assert.rejects(revogarConvite(db, pessoa, alvo, relogio), ErroSemPermissao);
});

test('o admin de um tenant não convida nem mexe em convite de outro, e a Thrust sim', async () => {
  const daBeta = await novoPapel(db, b.tenantId, 'Atendente', []);
  const naBeta = { tenantId: b.tenantId, email: 'nova@beta.test', papelId: daBeta };
  assert.deepEqual(await convidarUsuario(db, a.admin, naBeta, relogio), naoEncontrado);

  const r = await convidarUsuario(db, thrust, naBeta, relogio);
  assert.ok(r.ok);
  const conviteId: string = r.conviteId;
  await cliente.convites.update({ where: { id: conviteId }, data: { enviadoEm: relogio.agora(), envios: 1 } });
  relogio.avancar(120_000);

  // O convite é da Beta: nem pelo próprio tenant o admin da Alfa chega nele.
  for (const tenantId of [a.tenantId, b.tenantId]) {
    const alvo = { tenantId, conviteId };
    assert.deepEqual(await reenviarConvite(db, a.admin, alvo, relogio), naoEncontrado);
    assert.deepEqual(await revogarConvite(db, a.admin, alvo, relogio), naoEncontrado);
  }
  assert.equal((await cliente.convites.findUniqueOrThrow({ where: { id: conviteId } })).status, 'pendente');
  assert.deepEqual(await reenviarConvite(db, thrust, { tenantId: b.tenantId, conviteId }, relogio), {
    ok: true,
  });
});
