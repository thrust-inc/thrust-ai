import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  convidarUsuario,
  listarUsuarios,
  alterarPapelDoUsuario,
  removerUsuario,
  resolverCtxUsuario,
  ErroSemPermissao,
  ErroSemVinculo,
  CTX_SISTEMA,
  type CtxUsuario,
} from '../../../src/index.ts';
import { ctxThrust, novaPessoa, novoPapel, novoTenant, tiposDeEvento, type TenantDeTeste } from './apoio.ts';

const pool = novoPool();
const db = criarDb(novoPool(10));
const cliente = db.cliente(CTX_SISTEMA);
let relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));

let thrust: CtxUsuario;
let a: TenantDeTeste;
let b: TenantDeTeste;
let atendenteA: string;
let pessoa: CtxUsuario;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
  thrust = await ctxThrust(db, relogio);
  a = await novoTenant(db, 'Alfa');
  b = await novoTenant(db, 'Beta');
  atendenteA = await novoPapel(db, a.tenantId, 'Atendente', ['conversas.responder']);
  pessoa = await novaPessoa(db, a.tenantId, atendenteA, 'pessoa@alfa.test');
});
after(async () => {
  await pool.end();
  await db.fechar();
});

const naoEncontrado = { ok: false, codigo: 'nao_encontrado' };
const papelDe = async (userId: string) =>
  (await cliente.tenantUsers.findFirstOrThrow({ where: { userId, tenantId: a.tenantId } })).roleId;

test('a lista traz as pessoas do tenant com o papel e os convites pendentes, com o vencido marcado', async () => {
  const c1 = await convidarUsuario(
    db,
    a.admin,
    { tenantId: a.tenantId, email: 'nova@alfa.test', papelId: atendenteA },
    relogio,
  );
  const c2 = await convidarUsuario(
    db,
    a.admin,
    { tenantId: a.tenantId, email: 'velha@alfa.test', papelId: atendenteA },
    relogio,
  );
  assert.ok(c1.ok && c2.ok);
  await cliente.convites.update({
    where: { id: c1.conviteId },
    data: { expiraEm: new Date('2026-12-04T12:00:00Z'), enviadoEm: relogio.agora(), envios: 1 },
  });
  await cliente.convites.update({
    where: { id: c2.conviteId },
    data: { expiraEm: new Date('2026-12-01T11:00:00Z'), enviadoEm: new Date('2026-11-28T11:00:00Z'), envios: 1 },
  });
  await convidarUsuario(db, b.admin, { tenantId: b.tenantId, email: 'x@beta.test', papelId: b.papelAdminId }, relogio);

  const r = await listarUsuarios(db, a.admin, a.tenantId, relogio);

  assert.ok(r.ok);
  assert.deepEqual(r.tenant, { id: a.tenantId, nome: 'Alfa', tipo: 'imobiliaria' });
  assert.deepEqual(
    r.usuarios.map((u) => [u.email, u.papel.nome, u.papel.administrador, u.voce]),
    [
      ['admin@alfa.test', 'Administrador', true, true],
      ['pessoa@alfa.test', 'Atendente', false, false],
    ],
  );
  assert.deepEqual(
    r.convites.map((c) => [c.email, c.papel?.nome, c.expirado, c.envios, c.convidadoPor]),
    [
      ['nova@alfa.test', 'Atendente', false, 1, 'admin'],
      ['velha@alfa.test', 'Atendente', true, 1, 'admin'],
    ],
  );
  // O hash do token não sai do DOMAIN.
  assert.ok(!JSON.stringify(r).includes('tokenHash'));
});

test('trocar o papel vale no ctx da pessoa na requisição seguinte', async () => {
  const leitor = await novoPapel(db, a.tenantId, 'Leitor', ['alertas.ver']);

  const r = await alterarPapelDoUsuario(
    db,
    a.admin,
    { tenantId: a.tenantId, userId: pessoa.userId, papelId: leitor },
    relogio,
  );

  assert.deepEqual(r, { ok: true });
  assert.deepEqual((await resolverCtxUsuario(db, pessoa.userId)).permissoes, ['alertas.ver']);
  assert.ok((await tiposDeEvento(db)).includes('usuario_papel_alterado'));
});

test('o papel novo tem de ser do tenant, e ninguém promove acima de si', async () => {
  const daBeta = await novoPapel(db, b.tenantId, 'Atendente', []);
  const gestorId = await novoPapel(db, a.tenantId, 'Gestor', ['usuarios.gerir']);
  const gestor = await novaPessoa(db, a.tenantId, gestorId, 'gestor@alfa.test');
  const alvo = { tenantId: a.tenantId, userId: pessoa.userId };

  assert.deepEqual(await alterarPapelDoUsuario(db, a.admin, { ...alvo, papelId: daBeta }, relogio), {
    ok: false,
    codigo: 'papel_invalido',
  });
  assert.deepEqual(await alterarPapelDoUsuario(db, gestor, { ...alvo, papelId: a.papelAdminId }, relogio), {
    ok: false,
    codigo: 'permissao_excedente',
  });
  assert.equal(await papelDe(pessoa.userId), atendenteA);
});

test('ninguém rebaixa nem remove quem tem mais do que a própria pessoa', async () => {
  const gestorId = await novoPapel(db, a.tenantId, 'Gestor', ['usuarios.gerir']);
  const gestor = await novaPessoa(db, a.tenantId, gestorId, 'gestor@alfa.test');
  const alvo = { tenantId: a.tenantId, userId: a.admin.userId };

  assert.deepEqual(await alterarPapelDoUsuario(db, gestor, { ...alvo, papelId: atendenteA }, relogio), {
    ok: false,
    codigo: 'permissao_excedente',
  });
  assert.deepEqual(await removerUsuario(db, gestor, alvo, relogio), { ok: false, codigo: 'permissao_excedente' });
  assert.equal(await papelDe(a.admin.userId), a.papelAdminId);
});

test('ninguém troca o próprio papel nem remove o próprio acesso', async () => {
  const alvo = { tenantId: a.tenantId, userId: a.admin.userId };
  assert.deepEqual(await alterarPapelDoUsuario(db, a.admin, { ...alvo, papelId: atendenteA }, relogio), {
    ok: false,
    codigo: 'proprio_usuario',
  });
  assert.deepEqual(await removerUsuario(db, a.admin, alvo, relogio), { ok: false, codigo: 'proprio_usuario' });
});

test('o último administrador do tenant não é rebaixado nem removido, nem pela Thrust', async () => {
  const alvo = { tenantId: a.tenantId, userId: a.admin.userId };
  assert.deepEqual(await alterarPapelDoUsuario(db, thrust, { ...alvo, papelId: atendenteA }, relogio), {
    ok: false,
    codigo: 'ultimo_admin',
  });
  assert.deepEqual(await removerUsuario(db, thrust, alvo, relogio), { ok: false, codigo: 'ultimo_admin' });

  const segundo = await novaPessoa(db, a.tenantId, a.papelAdminId, 'admin2@alfa.test');
  assert.deepEqual(await removerUsuario(db, segundo, alvo, relogio), { ok: true });
});

test('dois administradores que se removem ao mesmo tempo não deixam o tenant sem nenhum', async () => {
  const segundo = await novaPessoa(db, a.tenantId, a.papelAdminId, 'admin2@alfa.test');

  const respostas = await Promise.allSettled([
    removerUsuario(db, a.admin, { tenantId: a.tenantId, userId: segundo.userId }, relogio),
    removerUsuario(db, segundo, { tenantId: a.tenantId, userId: a.admin.userId }, relogio),
  ]);

  // Quem chega depois da trava já foi removido: a ação dele é recusada por falta de permissão.
  assert.equal(respostas.filter((r) => r.status === 'fulfilled' && r.value.ok).length, 1);
  const recusada = respostas.find((r) => r.status === 'rejected');
  assert.ok(recusada && recusada.reason instanceof ErroSemPermissao);
  assert.equal(await cliente.tenantUsers.count({ where: { tenantId: a.tenantId, roleId: a.papelAdminId } }), 1);
});

test('remover tira o vínculo, encerra as sessões e revoga os convites que a pessoa fez', async () => {
  const gestorId = await novoPapel(db, a.tenantId, 'Gestor', ['usuarios.gerir', 'conversas.responder']);
  const gestor = await novaPessoa(db, a.tenantId, gestorId, 'gestor@alfa.test');
  const feito = await convidarUsuario(
    db,
    gestor,
    { tenantId: a.tenantId, email: 'x@alfa.test', papelId: atendenteA },
    relogio,
  );
  const doAdmin = await convidarUsuario(
    db,
    a.admin,
    { tenantId: a.tenantId, email: 'y@alfa.test', papelId: atendenteA },
    relogio,
  );
  assert.ok(feito.ok && doAdmin.ok);
  await cliente.sessoes.create({
    data: { userId: gestor.userId, token: 'sessao-do-gestor', expiraEm: new Date('2027-01-01T00:00:00Z') },
  });

  assert.deepEqual(await removerUsuario(db, a.admin, { tenantId: a.tenantId, userId: gestor.userId }, relogio), {
    ok: true,
  });

  await assert.rejects(resolverCtxUsuario(db, gestor.userId), ErroSemVinculo);
  assert.equal(await cliente.sessoes.count({ where: { userId: gestor.userId } }), 0);
  // A conta fica: o histórico de auditoria aponta para ela.
  assert.equal(await cliente.users.count({ where: { id: gestor.userId } }), 1);
  assert.equal((await cliente.convites.findUniqueOrThrow({ where: { id: feito.conviteId } })).status, 'revogado');
  assert.equal((await cliente.convites.findUniqueOrThrow({ where: { id: doAdmin.conviteId } })).status, 'pendente');
  assert.ok((await tiposDeEvento(db)).includes('usuario_removido'));
});

test('sem usuarios.gerir não se lista, troca papel nem remove', async () => {
  const alvo = { tenantId: a.tenantId, userId: a.admin.userId };
  await assert.rejects(listarUsuarios(db, pessoa, a.tenantId, relogio), ErroSemPermissao);
  await assert.rejects(alterarPapelDoUsuario(db, pessoa, { ...alvo, papelId: atendenteA }, relogio), ErroSemPermissao);
  await assert.rejects(removerUsuario(db, pessoa, alvo, relogio), ErroSemPermissao);
});

test('o admin de um tenant não vê nem mexe nas pessoas de outro, e a Thrust sim', async () => {
  const daBeta = await novoPapel(db, b.tenantId, 'Atendente', []);
  const outra = await novaPessoa(db, b.tenantId, daBeta, 'pessoa@beta.test');

  assert.deepEqual(await listarUsuarios(db, a.admin, b.tenantId, relogio), naoEncontrado);
  // A pessoa é da Beta: nem pelo próprio tenant o admin da Alfa chega nela.
  for (const tenantId of [a.tenantId, b.tenantId]) {
    const alvo = { tenantId, userId: outra.userId };
    assert.deepEqual(
      await alterarPapelDoUsuario(db, a.admin, { ...alvo, papelId: atendenteA }, relogio),
      naoEncontrado,
    );
    assert.deepEqual(await removerUsuario(db, a.admin, alvo, relogio), naoEncontrado);
  }
  assert.equal((await resolverCtxUsuario(db, outra.userId)).tenantId, b.tenantId);

  const r = await listarUsuarios(db, thrust, b.tenantId, relogio);
  assert.ok(r.ok && r.usuarios.length === 2);
  assert.deepEqual(await removerUsuario(db, thrust, { tenantId: b.tenantId, userId: outra.userId }, relogio), {
    ok: true,
  });
});
