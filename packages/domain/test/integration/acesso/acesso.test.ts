import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  criarAcesso,
  semearAdmin,
  relogioFixo,
  ErroSemVinculo,
  COOKIES_DE_SESSAO,
  PERMISSOES,
} from '../../../src/index.ts';
import { ADMIN, SEGREDO, URL_BASE, cookieDe, entrar, headersComCookie, postar } from './apoio.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const acesso = criarAcesso(db, { segredo: SEGREDO, urlBase: URL_BASE }, relogio);
const URL_HTTPS = 'https://painel.thrust.test';
const acessoHttps = criarAcesso(db, { segredo: SEGREDO, urlBase: URL_HTTPS }, relogio);

let admin: { userId: string; tenantId: string };

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  admin = await semearAdmin(db, ADMIN, relogio);
});
after(async () => {
  await pool.end();
  await db.fechar();
});

const cliente = db.cliente();
const eventos = () => cliente.eventos.findMany({ orderBy: { id: 'asc' } });

test('senha certa abre uma sessão no banco e devolve o cookie HttpOnly e SameSite=Lax', async () => {
  const res = await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: '203.0.113.7' });

  assert.equal(res.status, 200);
  const cookies = res.headers.getSetCookie();
  assert.equal(cookies.length, 1, 'só o cookie da sessão, sem cópia dos dados da sessão');
  const [cookie] = cookies as [string];
  assert.ok(cookie.startsWith(`${COOKIES_DE_SESSAO[0]}=`), cookie);
  assert.match(cookie, /; HttpOnly/i);
  assert.match(cookie, /; SameSite=Lax/i);
  assert.match(cookie, /; Path=\//i);
  assert.match(cookie, /; Max-Age=604800/i);
  assert.doesNotMatch(cookie, /; Secure/i, 'em http o navegador recusaria um cookie Secure');
  assert.doesNotMatch(cookie, /; Domain=/i);

  const sessoes = await cliente.sessoes.findMany();
  assert.equal(sessoes.length, 1);
  assert.deepEqual([sessoes[0]!.userId, sessoes[0]!.ip], [admin.userId, '203.0.113.7']);
  assert.match(sessoes[0]!.id, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
});

test('com a URL base em https o cookie é Secure e leva o prefixo __Secure-', async () => {
  const res = await entrar(acessoHttps, ADMIN.email, ADMIN.senha, { urlBase: URL_HTTPS });

  assert.equal(res.status, 200);
  const [cookie] = res.headers.getSetCookie() as [string];
  assert.ok(cookie.startsWith(`${COOKIES_DE_SESSAO[1]}=`), cookie);
  assert.match(cookie, /; Secure/i);
  assert.match(cookie, /; HttpOnly/i);
  assert.match(cookie, /; SameSite=Lax/i);
});

test('senha errada e e-mail desconhecido recebem a mesma resposta', async () => {
  const errada = await entrar(acesso, ADMIN.email, 'senha-errada-bem-longa');
  const desconhecido = await entrar(acesso, 'ninguem@thrust.test', 'senha-errada-bem-longa');

  assert.equal(errada.status, 401);
  assert.equal(desconhecido.status, 401);
  assert.deepEqual(await errada.json(), await desconhecido.json());
  assert.equal(errada.headers.getSetCookie().length, 0);
  assert.equal(await cliente.sessoes.count(), 0);
});

test('o cadastro é fechado: ninguém cria usuário pelas rotas do login', async () => {
  const res = await postar(acesso, '/sign-up/email', {
    email: 'novo@thrust.test',
    password: 'senha-longa-de-teste',
    name: 'Novo',
  });

  assert.equal(res.status, 404);
  assert.equal(await cliente.users.count(), 1);
});

test('as rotas da biblioteca que a Fase 1 não usa respondem 404', async () => {
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha));
  for (const [rota, corpo] of [
    ['/change-password', { currentPassword: ADMIN.senha, newPassword: 'outra-senha-bem-longa' }],
    ['/change-email', { newEmail: 'outro@thrust.test' }],
    ['/update-user', { name: 'Outro' }],
    ['/delete-user', {}],
    ['/request-password-reset', { email: ADMIN.email }],
    ['/sign-in/social', { provider: 'google' }],
    ['//sign-up/email', { email: 'novo@thrust.test', password: 'senha-longa-de-teste', name: 'Novo' }],
  ] as const) {
    assert.equal((await postar(acesso, rota, corpo, { cookie })).status, 404, rota);
  }
  const usuario = await cliente.users.findFirstOrThrow();
  assert.deepEqual([usuario.email, usuario.nome], [ADMIN.email, ADMIN.nome]);
});

test('login vindo de outro site é recusado', async () => {
  const res = await entrar(acesso, ADMIN.email, ADMIN.senha, { origem: 'https://site-malicioso.test' });

  assert.equal(res.status, 403);
  assert.equal(await cliente.sessoes.count(), 0);
});

test('o tenantId vem da sessão, e o que a requisição envia é ignorado', async () => {
  const outro = await cliente.tenants.create({ data: { nome: 'Outra', tipo: 'incorporadora' } });
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha));

  // sessao() só recebe headers: o corpo e a URL de quem chama não têm por onde entrar.
  const sessao = await acesso.sessao(
    headersComCookie(cookie, { 'x-tenant-id': outro.id, tenantid: outro.id, 'content-type': 'application/json' }),
  );

  assert.ok(sessao);
  assert.deepEqual(sessao.ctx, {
    ator: 'usuario',
    userId: admin.userId,
    tenantId: admin.tenantId,
    permissoes: [...PERMISSOES].sort(),
  });
  assert.deepEqual([sessao.nome, sessao.email], [ADMIN.nome, ADMIN.email]);
});

test('um tenantId no corpo do login não muda o tenant da sessão', async () => {
  const outro = await cliente.tenants.create({ data: { nome: 'Outra', tipo: 'incorporadora' } });
  const res = await postar(acesso, '/sign-in/email', {
    email: ADMIN.email,
    password: ADMIN.senha,
    tenantId: outro.id,
  });

  const sessao = await acesso.sessao(headersComCookie(cookieDe(res)));
  assert.equal(sessao?.ctx.tenantId, admin.tenantId);
});

test('sem cookie, com cookie inventado ou com a assinatura trocada não há sessão', async () => {
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha));
  const adulterado = cookie.slice(0, -4) + (cookie.endsWith('AAAA') ? 'BBBB' : 'AAAA');

  assert.equal(await acesso.sessao(new Headers()), null);
  assert.equal(await acesso.sessao(headersComCookie(`${COOKIES_DE_SESSAO[0]}=inventado.assinatura`)), null);
  assert.equal(await acesso.sessao(headersComCookie(adulterado)), null);
});

test('apagar a linha de Sessoes encerra a sessão na requisição seguinte', async () => {
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha));
  assert.ok(await acesso.sessao(headersComCookie(cookie)));

  await cliente.sessoes.deleteMany();

  assert.equal(await acesso.sessao(headersComCookie(cookie)), null);
});

test('sessão vencida não vale', async () => {
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha));
  await cliente.sessoes.updateMany({ data: { expiraEm: new Date(Date.now() - 1000) } });

  assert.equal(await acesso.sessao(headersComCookie(cookie)), null);
});

test('usuário autenticado sem vínculo de tenant não recebe ctx', async () => {
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha));
  await cliente.tenantUsers.deleteMany();

  await assert.rejects(acesso.sessao(headersComCookie(cookie)), ErroSemVinculo);
});

test('sair apaga a sessão do banco e limpa o cookie', async () => {
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha));

  const res = await postar(acesso, '/sign-out', {}, { cookie });

  assert.equal(res.status, 200);
  assert.match(res.headers.getSetCookie().join('\n'), new RegExp(`${COOKIES_DE_SESSAO[0]}=;.*Max-Age=0`, 'i'));
  assert.equal(await cliente.sessoes.count(), 0);
  assert.equal(await acesso.sessao(headersComCookie(cookie)), null);
});

test('entrar, errar a senha e sair gravam em Eventos, sem o e-mail tentado', async () => {
  const ip = '203.0.113.9';
  await entrar(acesso, 'ninguem@thrust.test', 'senha-errada-bem-longa', { ip });
  const cookie = cookieDe(await entrar(acesso, ADMIN.email, ADMIN.senha, { ip }));
  await postar(acesso, '/sign-out', {}, { cookie, ip });

  const gravados = (await eventos()).map((e) => ({
    tipo: e.tipo,
    entidade: e.entidade,
    entidadeId: e.entidadeId,
    ator: e.ator,
    userId: e.userId,
    dados: e.dados,
    em: e.createdAt.toISOString(),
  }));
  const em = '2026-12-01T12:00:00.000Z';
  assert.deepEqual(gravados, [
    { tipo: 'login_falhou', entidade: 'Acesso', entidadeId: ip, ator: 'sistema', userId: null, dados: null, em },
    {
      tipo: 'login',
      entidade: 'Users',
      entidadeId: admin.userId,
      ator: 'usuario',
      userId: admin.userId,
      dados: { ip },
      em,
    },
    {
      tipo: 'logout',
      entidade: 'Users',
      entidadeId: admin.userId,
      ator: 'usuario',
      userId: admin.userId,
      dados: null,
      em,
    },
  ]);
  assert.ok(!JSON.stringify(gravados).includes('ninguem@thrust.test'));
});

test('sair sem sessão não grava logout', async () => {
  await postar(acesso, '/sign-out', {});
  assert.deepEqual(await eventos(), []);
});
