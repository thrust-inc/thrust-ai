import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  listarTenants,
  criarTenant,
  ErroSemPermissao,
  CTX_SISTEMA,
  type CtxUsuario,
} from '../../../src/index.ts';
import { ctxThrust, jobsDeConvite, novaPessoa, novoTenant, tiposDeEvento, type TenantDeTeste } from './apoio.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const cliente = db.cliente(CTX_SISTEMA);
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));

let thrust: CtxUsuario;
let a: TenantDeTeste;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  thrust = await ctxThrust(db, relogio);
  a = await novoTenant(db, 'Alfa');
});
after(async () => {
  await pool.end();
  await db.fechar();
});

const novo = {
  nome: ' Construtora Gama ',
  tipo: 'incorporadora',
  emailAdmin: 'Dono@Gama.Test',
  nomeAdmin: 'Dona Gama',
};

test('a Thrust cria o tenant com o papel Administrador e o convite do primeiro admin, tudo junto', async () => {
  const r = await criarTenant(db, thrust, novo, relogio);

  assert.ok(r.ok);
  const tenant = await cliente.tenants.findUniqueOrThrow({ where: { id: r.tenantId } });
  assert.deepEqual([tenant.nome, tenant.tipo], ['Construtora Gama', 'incorporadora']);
  const papeis = await cliente.roles.findMany({ where: { tenantId: r.tenantId } });
  assert.deepEqual(
    papeis.map((p) => [p.nome, p.administrador]),
    [['Administrador', true]],
  );
  const convite = await cliente.convites.findUniqueOrThrow({ where: { id: r.conviteId } });
  assert.deepEqual(
    [convite.tenantId, convite.roleId, convite.email, convite.nome, convite.status],
    [r.tenantId, papeis[0]!.id, 'dono@gama.test', 'Dona Gama', 'pendente'],
  );
  assert.deepEqual(await jobsDeConvite(db), [{ conviteId: r.conviteId, key: `convite:${r.conviteId}` }]);
  const tipos = await tiposDeEvento(db);
  for (const tipo of ['tenant_criado', 'papel_criado', 'convite_criado']) assert.ok(tipos.includes(tipo), tipo);
});

test('dados inválidos são recusados e nada é criado', async () => {
  const antes = await cliente.tenants.count();
  const casos: [Record<string, unknown>, string][] = [
    [{ nome: '   ' }, 'nome_invalido'],
    [{ nome: 'x'.repeat(121) }, 'nome_invalido'],
    [{ tipo: 'plataforma' }, 'tipo_invalido'],
    [{ tipo: 'outro' }, 'tipo_invalido'],
    [{ emailAdmin: 'sem-arroba' }, 'email_invalido'],
    [{ nome: 'alfa' }, 'nome_em_uso'],
    [{ emailAdmin: 'admin@alfa.test' }, 'email_em_outro_tenant'],
  ];
  for (const [troca, codigo] of casos) {
    assert.deepEqual(await criarTenant(db, thrust, { ...novo, ...troca } as typeof novo, relogio), {
      ok: false,
      codigo,
    });
  }
  assert.equal(await cliente.tenants.count(), antes);
  assert.equal(await cliente.convites.count(), 0);
});

test('só quem tem tenants.gerir cria e lista tenants', async () => {
  await assert.rejects(criarTenant(db, a.admin, novo, relogio), ErroSemPermissao);
  await assert.rejects(listarTenants(db, a.admin), ErroSemPermissao);
  // Papel de cliente com a chave gravada à força também não passa: o ctx descarta a chave.
  const papel = await cliente.roles.create({
    data: { nome: 'Esperto', tenantId: a.tenantId, permissions: { create: [{ chave: 'tenants.gerir' }] } },
  });
  const esperto = await novaPessoa(db, a.tenantId, papel.id, 'esperto@alfa.test');
  await assert.rejects(criarTenant(db, esperto, novo, relogio), ErroSemPermissao);
});

test('a lista traz todos os tenants com o número de pessoas e de convites pendentes', async () => {
  await criarTenant(db, thrust, novo, relogio);

  const tenants = await listarTenants(db, thrust);

  assert.deepEqual(
    tenants.map((t) => [t.nome, t.tipo, t.usuarios, t.convitesPendentes]),
    [
      ['Alfa', 'imobiliaria', 1, 0],
      ['Construtora Gama', 'incorporadora', 0, 1],
      ['Thrust', 'plataforma', 1, 0],
    ],
  );
});
