import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  resolverCtxUsuario,
  ErroSemVinculo,
  ErroVinculoAmbiguo,
  PERMISSOES,
  PERMISSOES_DE_TENANT,
} from '../../../src/index.ts';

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
const novoTenant = (nome: string, tipo: 'plataforma' | 'imobiliaria' = 'plataforma') =>
  cliente.tenants.create({ data: { nome, tipo } });
const novoPapel = (nome: string, chaves: string[], extra: { tenantId?: string; administrador?: boolean } = {}) =>
  cliente.roles.create({ data: { nome, ...extra, permissions: { create: chaves.map((chave) => ({ chave })) } } });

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

test('o papel administrador recebe todas as permissões do escopo do tenant, sem linhas em Permissions', async () => {
  const usuario = await novoUsuario('admin@cliente.test');
  const tenant = await novoTenant('Imobiliária', 'imobiliaria');
  const papel = await novoPapel('Administrador', [], { tenantId: tenant.id, administrador: true });
  await cliente.tenantUsers.create({ data: { userId: usuario.id, tenantId: tenant.id, roleId: papel.id } });

  assert.deepEqual((await resolverCtxUsuario(db, usuario.id)).permissoes, [...PERMISSOES_DE_TENANT].sort());
});

test('o administrador da plataforma recebe também as permissões de plataforma', async () => {
  const usuario = await novoUsuario('a@thrust.test');
  const tenant = await novoTenant('Thrust');
  const papel = await novoPapel('admin_thrust', [], { administrador: true });
  await cliente.tenantUsers.create({ data: { userId: usuario.id, tenantId: tenant.id, roleId: papel.id } });

  assert.deepEqual((await resolverCtxUsuario(db, usuario.id)).permissoes, [...PERMISSOES].sort());
});

test('permissão de plataforma gravada em papel de tenant de cliente não entra no ctx', async () => {
  const usuario = await novoUsuario('esperto@cliente.test');
  const tenant = await novoTenant('Imobiliária', 'imobiliaria');
  const papel = await novoPapel('Gestor', ['tenants.gerir', 'usuarios.gerir'], { tenantId: tenant.id });
  await cliente.tenantUsers.create({ data: { userId: usuario.id, tenantId: tenant.id, roleId: papel.id } });

  assert.deepEqual((await resolverCtxUsuario(db, usuario.id)).permissoes, ['usuarios.gerir']);
});
