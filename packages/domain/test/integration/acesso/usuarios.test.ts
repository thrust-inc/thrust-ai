import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  criarAcesso,
  semearAdmin,
  definirSenha,
  relogioFixo,
  ErroSenhaInvalida,
  ErroUsuarioNaoEncontrado,
  PERMISSOES,
  PAPEL_ADMIN_THRUST,
} from '../../../src/index.ts';
import { ADMIN, SEGREDO, URL_BASE, cookieDe, entrar, headersComCookie } from './apoio.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const acesso = criarAcesso(db, { segredo: SEGREDO, urlBase: URL_BASE }, relogio);

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(async () => {
  await pool.end();
  await db.fechar();
});

const cliente = db.cliente();
const contar = async () => ({
  tenants: await cliente.tenants.count(),
  papeis: await cliente.roles.count(),
  permissoes: await cliente.permissions.count(),
  usuarios: await cliente.users.count(),
  contas: await cliente.contas.count(),
  vinculos: await cliente.tenantUsers.count(),
});

test('o seed cria o tenant da plataforma, o papel admin_thrust com todas as permissões e o admin', async () => {
  const { userId, tenantId, usuarioCriado } = await semearAdmin(db, ADMIN, relogio);

  assert.equal(usuarioCriado, true);
  // uuid v7, gerado pelo Prisma.
  assert.match(userId, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
  const tenant = await cliente.tenants.findUniqueOrThrow({ where: { id: tenantId } });
  assert.deepEqual([tenant.nome, tenant.tipo], ['Thrust', 'plataforma']);
  const vinculo = await cliente.tenantUsers.findFirstOrThrow({
    where: { userId },
    include: { role: { include: { permissions: true } } },
  });
  assert.equal(vinculo.role.nome, PAPEL_ADMIN_THRUST);
  assert.equal(vinculo.role.tenantId, null);
  assert.equal(vinculo.role.administrador, true);
  assert.deepEqual(vinculo.role.permissions.map((p) => p.chave).sort(), [...PERMISSOES].sort());
  const usuario = await cliente.users.findUniqueOrThrow({ where: { id: userId } });
  assert.deepEqual([usuario.email, usuario.nome, usuario.emailVerificado], [ADMIN.email, ADMIN.nome, true]);
});

test('a senha do seed é gravada como hash e vale no login', async () => {
  await semearAdmin(db, ADMIN, relogio);

  const conta = await cliente.contas.findFirstOrThrow();
  assert.equal(conta.provedorId, 'credential');
  assert.ok(conta.senha && !conta.senha.includes(ADMIN.senha));
  assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha)).status, 200);
});

test('o e-mail do seed é gravado em minúsculas', async () => {
  await semearAdmin(db, { ...ADMIN, email: '  Admin@Thrust.Test ' }, relogio);
  assert.equal((await cliente.users.findFirstOrThrow()).email, 'admin@thrust.test');
});

test('rodar o seed de novo não duplica nada nem troca a senha', async () => {
  await semearAdmin(db, ADMIN, relogio);
  const antes = await contar();

  const segunda = await semearAdmin(db, { ...ADMIN, senha: 'outra-senha-bem-longa' }, relogio);

  assert.equal(segunda.usuarioCriado, false);
  assert.deepEqual(await contar(), antes);
  assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha)).status, 200);
  assert.equal((await entrar(acesso, ADMIN.email, 'outra-senha-bem-longa', { ip: '203.0.113.11' })).status, 401);
});

test('o seed recusa senha curta e não grava nada', async () => {
  await assert.rejects(semearAdmin(db, { ...ADMIN, senha: 'curta' }, relogio), ErroSenhaInvalida);
  assert.equal(await cliente.users.count(), 0);
});

test('trocar a senha invalida a antiga, encerra as sessões e grava em Eventos', async () => {
  const { userId } = await semearAdmin(db, ADMIN, relogio);
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha));
  assert.ok(await acesso.sessao(headersComCookie(cookie)));

  const resultado = await definirSenha(db, { email: ADMIN.email, senha: 'senha-nova-bem-longa' }, relogio);

  assert.deepEqual(resultado, { userId, sessoesEncerradas: 1 });
  assert.equal(await acesso.sessao(headersComCookie(cookie)), null);
  assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: '203.0.113.11' })).status, 401);
  assert.equal((await entrar(acesso, ADMIN.email, 'senha-nova-bem-longa', { ip: '203.0.113.12' })).status, 200);
  const evento = await cliente.eventos.findFirstOrThrow({ where: { tipo: 'senha_redefinida' } });
  assert.deepEqual(
    [evento.entidade, evento.entidadeId, evento.ator, evento.dados],
    ['Users', userId, 'sistema', { sessoesEncerradas: 1 }],
  );
});

test('trocar a senha de quem não existe ou por senha curta é recusado', async () => {
  await semearAdmin(db, ADMIN, relogio);
  await assert.rejects(
    definirSenha(db, { email: 'ninguem@thrust.test', senha: 'senha-nova-bem-longa' }, relogio),
    ErroUsuarioNaoEncontrado,
  );
  await assert.rejects(definirSenha(db, { email: ADMIN.email, senha: 'curta' }, relogio), ErroSenhaInvalida);
  assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha)).status, 200);
});

test('o seed marca como administrador o papel admin_thrust que já existia', async () => {
  await cliente.roles.create({ data: { nome: PAPEL_ADMIN_THRUST } });

  const { userId } = await semearAdmin(db, ADMIN, relogio);

  const vinculo = await cliente.tenantUsers.findFirstOrThrow({ where: { userId }, include: { role: true } });
  assert.equal(vinculo.role.administrador, true);
  assert.equal(await cliente.roles.count(), 1);
});
