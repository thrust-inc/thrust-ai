import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarDb, resolverCtxUsuario, ErroSemVinculo, ErroVinculoAmbiguo } from '../../../src/index.ts';

const pool = novoPool();
const db = criarDb(novoPool());

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(async () => {
  await pool.end();
  await db.fechar();
});

const cliente = db.cliente();
const novoUsuario = (email: string) => cliente.users.create({ data: { nome: 'Pessoa', email } });
const novoTenant = (nome: string) => cliente.tenants.create({ data: { nome, tipo: 'plataforma' } });
const novoPapel = (nome: string, chaves: string[]) =>
  cliente.roles.create({ data: { nome, permissions: { create: chaves.map((chave) => ({ chave })) } } });

test('o ctx traz o tenant do vínculo e as permissões do papel', async () => {
  const usuario = await novoUsuario('a@thrust.test');
  const tenant = await novoTenant('Thrust');
  const papel = await novoPapel('admin_thrust', ['conversas.responder', 'alertas.ver']);
  await cliente.tenantUsers.create({ data: { userId: usuario.id, tenantId: tenant.id, roleId: papel.id } });

  const ctx = await resolverCtxUsuario(db, usuario.id);

  assert.deepEqual(ctx, {
    ator: 'usuario',
    userId: usuario.id,
    tenantId: tenant.id,
    permissoes: ['alertas.ver', 'conversas.responder'],
  });
  assert.ok(Object.isFrozen(ctx) && Object.isFrozen(ctx.permissoes));
});

test('as permissões de outro papel não entram no ctx', async () => {
  const usuario = await novoUsuario('a@thrust.test');
  const tenant = await novoTenant('Thrust');
  const papel = await novoPapel('operador', ['conversas.responder']);
  await novoPapel('admin_thrust', ['alertas.ver']);
  await cliente.tenantUsers.create({ data: { userId: usuario.id, tenantId: tenant.id, roleId: papel.id } });

  assert.deepEqual((await resolverCtxUsuario(db, usuario.id)).permissoes, ['conversas.responder']);
});

test('usuário sem vínculo de tenant não recebe ctx', async () => {
  const usuario = await novoUsuario('solto@thrust.test');
  await assert.rejects(resolverCtxUsuario(db, usuario.id), ErroSemVinculo);
});

test('usuário com dois tenants não recebe ctx enquanto não há tenant ativo', async () => {
  const usuario = await novoUsuario('dois@thrust.test');
  const papel = await novoPapel('admin_thrust', []);
  for (const nome of ['Thrust', 'Outra']) {
    const tenant = await novoTenant(nome);
    await cliente.tenantUsers.create({ data: { userId: usuario.id, tenantId: tenant.id, roleId: papel.id } });
  }
  await assert.rejects(resolverCtxUsuario(db, usuario.id), ErroVinculoAmbiguo);
});
