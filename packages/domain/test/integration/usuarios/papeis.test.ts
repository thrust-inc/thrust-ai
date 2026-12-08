import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  listarPapeis,
  criarPapel,
  alterarPapel,
  removerPapel,
  ErroSemPermissao,
  resolverCtxUsuario,
  PERMISSOES_DE_TENANT,
  type CtxUsuario,
} from '../../../src/index.ts';
import { ctxThrust, novaPessoa, novoPapel, novoTenant, tiposDeEvento, type TenantDeTeste } from './apoio.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const cliente = db.cliente();

let thrust: CtxUsuario;
let a: TenantDeTeste;
let b: TenantDeTeste;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  thrust = await ctxThrust(db, relogio);
  a = await novoTenant(db, 'Alfa');
  b = await novoTenant(db, 'Beta');
});
after(async () => {
  await pool.end();
  await db.fechar();
});

const chavesDe = async (papelId: string) =>
  (await cliente.permissions.findMany({ where: { roleId: papelId } })).map((p) => p.chave).sort();

test('o admin do tenant cria um papel com as permissões marcadas', async () => {
  const r = await criarPapel(
    db,
    a.admin,
    { tenantId: a.tenantId, nome: '  Atendente ', permissoes: ['conversas.responder', 'alertas.ver'] },
    relogio,
  );

  assert.ok(r.ok);
  const papel = await cliente.roles.findUniqueOrThrow({ where: { id: r.papelId } });
  assert.deepEqual([papel.nome, papel.tenantId, papel.administrador], ['Atendente', a.tenantId, false]);
  assert.deepEqual(await chavesDe(r.papelId), ['alertas.ver', 'conversas.responder']);
  assert.ok((await tiposDeEvento(db)).includes('papel_criado'));
});

test('a lista traz os papéis do tenant com as permissões efetivas, e só os dele', async () => {
  await novoPapel(db, a.tenantId, 'Atendente', ['conversas.responder']);
  await novoPapel(db, b.tenantId, 'Só da Beta', ['alertas.ver']);

  const r = await listarPapeis(db, a.admin, a.tenantId);

  assert.ok(r.ok);
  assert.deepEqual(
    r.papeis.map((p) => [p.nome, p.administrador, p.permissoes, p.usuarios]),
    [
      ['Administrador', true, [...PERMISSOES_DE_TENANT].sort(), 1],
      ['Atendente', false, ['conversas.responder'], 0],
    ],
  );
});

test('a lista do tenant da plataforma inclui o papel do sistema', async () => {
  const r = await listarPapeis(db, thrust, thrust.tenantId);
  assert.ok(r.ok);
  assert.deepEqual(
    r.papeis.map((p) => [p.nome, p.administrador]),
    [['admin_thrust', true]],
  );
});

test('permissão de plataforma não entra em papel de tenant de cliente, nem pela Thrust', async () => {
  const entrada = { tenantId: a.tenantId, nome: 'Gestor', permissoes: ['usuarios.gerir', 'tenants.gerir'] };
  assert.deepEqual(await criarPapel(db, thrust, entrada, relogio), { ok: false, codigo: 'permissao_invalida' });
  assert.deepEqual(await criarPapel(db, a.admin, entrada, relogio), { ok: false, codigo: 'permissao_invalida' });
  assert.deepEqual(await criarPapel(db, a.admin, { ...entrada, permissoes: ['inventada.chave'] }, relogio), {
    ok: false,
    codigo: 'permissao_invalida',
  });
});

test('ninguém cria nem altera papel com permissão que não possui', async () => {
  const gestorId = await novoPapel(db, a.tenantId, 'Gestor de papéis', ['papeis.gerir', 'alertas.ver']);
  const gestor = await novaPessoa(db, a.tenantId, gestorId, 'gestor@alfa.test');
  const atendenteId = await novoPapel(db, a.tenantId, 'Atendente', ['alertas.ver']);
  const excedente = { tenantId: a.tenantId, nome: 'Novo', permissoes: ['alertas.ver', 'usuarios.gerir'] };

  assert.deepEqual(await criarPapel(db, gestor, excedente, relogio), { ok: false, codigo: 'permissao_excedente' });
  assert.deepEqual(await alterarPapel(db, gestor, { ...excedente, papelId: atendenteId }, relogio), {
    ok: false,
    codigo: 'permissao_excedente',
  });
  assert.deepEqual(await chavesDe(atendenteId), ['alertas.ver']);
});

test('ninguém altera nem remove um papel que tem mais do que a própria pessoa', async () => {
  const gestorId = await novoPapel(db, a.tenantId, 'Gestor de papéis', ['papeis.gerir']);
  const gestor = await novaPessoa(db, a.tenantId, gestorId, 'gestor@alfa.test');
  const forteId = await novoPapel(db, a.tenantId, 'Forte', ['usuarios.gerir']);

  assert.deepEqual(
    await alterarPapel(db, gestor, { tenantId: a.tenantId, papelId: forteId, nome: 'Fraco', permissoes: [] }, relogio),
    { ok: false, codigo: 'permissao_excedente' },
  );
  assert.deepEqual(await removerPapel(db, gestor, { tenantId: a.tenantId, papelId: forteId }, relogio), {
    ok: false,
    codigo: 'permissao_excedente',
  });
  assert.deepEqual(await chavesDe(forteId), ['usuarios.gerir']);
});

test('alterar troca o nome e as permissões, e vale no ctx de quem tem o papel', async () => {
  const papelId = await novoPapel(db, a.tenantId, 'Atendente', ['alertas.ver']);
  const pessoa = await novaPessoa(db, a.tenantId, papelId, 'p@alfa.test');

  const r = await alterarPapel(
    db,
    a.admin,
    { tenantId: a.tenantId, papelId, nome: 'Atendente pleno', permissoes: ['conversas.responder'] },
    relogio,
  );

  assert.deepEqual(r, { ok: true });
  assert.deepEqual(await chavesDe(papelId), ['conversas.responder']);
  assert.deepEqual((await resolverCtxUsuario(db, pessoa.userId)).permissoes, ['conversas.responder']);
  assert.ok((await tiposDeEvento(db)).includes('papel_alterado'));
});

test('o papel administrador e o papel do sistema não são alterados nem removidos', async () => {
  const sistema = await cliente.roles.findFirstOrThrow({ where: { tenantId: null } });
  const alvo = { tenantId: a.tenantId, papelId: a.papelAdminId };

  assert.deepEqual(await alterarPapel(db, a.admin, { ...alvo, nome: 'Outro', permissoes: [] }, relogio), {
    ok: false,
    codigo: 'papel_protegido',
  });
  assert.deepEqual(await removerPapel(db, a.admin, alvo, relogio), { ok: false, codigo: 'papel_protegido' });
  assert.deepEqual(await removerPapel(db, thrust, { tenantId: thrust.tenantId, papelId: sistema.id }, relogio), {
    ok: false,
    codigo: 'papel_protegido',
  });
});

test('nome repetido no tenant é recusado, e nome vazio ou longo demais também', async () => {
  await novoPapel(db, a.tenantId, 'Atendente', []);
  const base = { tenantId: a.tenantId, permissoes: [] };

  assert.deepEqual(await criarPapel(db, a.admin, { ...base, nome: 'atendente' }, relogio), {
    ok: false,
    codigo: 'nome_em_uso',
  });
  assert.deepEqual(await criarPapel(db, a.admin, { ...base, nome: '   ' }, relogio), {
    ok: false,
    codigo: 'nome_invalido',
  });
  assert.deepEqual(await criarPapel(db, a.admin, { ...base, nome: 'x'.repeat(61) }, relogio), {
    ok: false,
    codigo: 'nome_invalido',
  });
  assert.ok((await criarPapel(db, b.admin, { ...base, tenantId: b.tenantId, nome: 'Atendente' }, relogio)).ok);
});

test('papel com pessoa vinculada não é removido; sem ninguém, é', async () => {
  const papelId = await novoPapel(db, a.tenantId, 'Atendente', ['alertas.ver']);
  const pessoa = await novaPessoa(db, a.tenantId, papelId, 'p@alfa.test');
  const alvo = { tenantId: a.tenantId, papelId };

  assert.deepEqual(await removerPapel(db, a.admin, alvo, relogio), { ok: false, codigo: 'papel_em_uso' });

  await cliente.tenantUsers.deleteMany({ where: { userId: pessoa.userId } });
  assert.deepEqual(await removerPapel(db, a.admin, alvo, relogio), { ok: true });
  assert.equal(await cliente.roles.count({ where: { id: papelId } }), 0);
  assert.ok((await tiposDeEvento(db)).includes('papel_removido'));
});

test('sem papeis.gerir não se cria, altera nem remove papel', async () => {
  const papelId = await novoPapel(db, a.tenantId, 'Atendente', ['alertas.ver', 'usuarios.gerir']);
  const pessoa = await novaPessoa(db, a.tenantId, papelId, 'p@alfa.test');
  const alvo = { tenantId: a.tenantId, papelId };

  await assert.rejects(
    criarPapel(db, pessoa, { tenantId: a.tenantId, nome: 'X', permissoes: [] }, relogio),
    ErroSemPermissao,
  );
  await assert.rejects(alterarPapel(db, pessoa, { ...alvo, nome: 'X', permissoes: [] }, relogio), ErroSemPermissao);
  await assert.rejects(removerPapel(db, pessoa, alvo, relogio), ErroSemPermissao);
  // Quem gere usuários vê os papéis, para escolher um no convite.
  assert.ok((await listarPapeis(db, pessoa, a.tenantId)).ok);
});

test('o admin de um tenant não alcança os papéis de outro, e a Thrust alcança', async () => {
  const daBeta = await novoPapel(db, b.tenantId, 'Atendente', ['alertas.ver']);
  const naoEncontrado = { ok: false, codigo: 'nao_encontrado' };

  assert.deepEqual(await listarPapeis(db, a.admin, b.tenantId), naoEncontrado);
  assert.deepEqual(
    await criarPapel(db, a.admin, { tenantId: b.tenantId, nome: 'X', permissoes: [] }, relogio),
    naoEncontrado,
  );
  // O papel é da Beta: nem pelo próprio tenant o admin da Alfa chega nele.
  for (const tenantId of [a.tenantId, b.tenantId]) {
    const alvo = { tenantId, papelId: daBeta };
    assert.deepEqual(await alterarPapel(db, a.admin, { ...alvo, nome: 'X', permissoes: [] }, relogio), naoEncontrado);
    assert.deepEqual(await removerPapel(db, a.admin, alvo, relogio), naoEncontrado);
  }
  assert.deepEqual(await chavesDe(daBeta), ['alertas.ver']);

  assert.ok((await listarPapeis(db, thrust, b.tenantId)).ok);
  assert.deepEqual(
    await alterarPapel(db, thrust, { tenantId: b.tenantId, papelId: daBeta, nome: 'Y', permissoes: [] }, relogio),
    { ok: true },
  );
});
