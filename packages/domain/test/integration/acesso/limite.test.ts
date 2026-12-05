// Teste de aceite da etapa 5: a 6ª tentativa de login em 15 min a partir do mesmo IP é
// recusada, certa ou errada.
import { before, beforeEach, after, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarDb, criarAcesso, semearAdmin, relogioFixo } from '../../../src/index.ts';
import { ADMIN, SEGREDO, URL_BASE, entrar } from './apoio.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const config = { segredo: SEGREDO, urlBase: URL_BASE };
const acesso = criarAcesso(db, config, relogio);
// Outra instância do web, com o mesmo banco.
const outraInstancia = criarAcesso(db, config, relogio);

const IP_A = '203.0.113.20';
const IP_B = '203.0.113.21';
const ERRADA = 'senha-errada-bem-longa';

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await semearAdmin(db, ADMIN, relogio);
});
after(async () => {
  mock.timers.reset();
  await pool.end();
  await db.fechar();
});

const cliente = db.cliente();

async function errarCincoVezes(ip: string) {
  for (let i = 1; i <= 5; i++) {
    assert.equal((await entrar(acesso, ADMIN.email, ERRADA, { ip })).status, 401, `tentativa ${i}`);
  }
}

test('a 6ª tentativa em 15 min do mesmo IP é recusada, mesmo com a senha certa', async () => {
  await errarCincoVezes(IP_A);

  const sexta = await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: IP_A });

  assert.equal(sexta.status, 429);
  const espera = Number(sexta.headers.get('x-retry-after'));
  assert.ok(espera > 0 && espera <= 15 * 60, `espera de ${espera}s`);
  assert.equal(sexta.headers.getSetCookie().length, 0);
  assert.equal(await cliente.sessoes.count(), 0);
});

test('tentativas certas também contam', async () => {
  for (let i = 1; i <= 5; i++) {
    assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: IP_A })).status, 200, `tentativa ${i}`);
  }
  assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: IP_A })).status, 429);
});

test('o limite é por IP: outro IP continua entrando', async () => {
  await errarCincoVezes(IP_A);

  assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: IP_B })).status, 200);
});

test('o bloqueio não revela se o e-mail existe', async () => {
  await errarCincoVezes(IP_A);

  const existente = await entrar(acesso, ADMIN.email, ERRADA, { ip: IP_A });
  const desconhecido = await entrar(acesso, 'ninguem@thrust.test', ERRADA, { ip: IP_A });

  assert.deepEqual([existente.status, desconhecido.status], [429, 429]);
  assert.deepEqual(await existente.json(), await desconhecido.json());
});

test('o contador fica no banco e vale entre instâncias do web', async () => {
  await errarCincoVezes(IP_A);

  assert.equal((await entrar(outraInstancia, ADMIN.email, ADMIN.senha, { ip: IP_A })).status, 429);
  const linhas = await cliente.limitesTaxa.findMany();
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0]!.contagem, 5);
  assert.ok(linhas[0]!.chave.includes(IP_A), linhas[0]!.chave);
});

test('o IP vem do header da plataforma: x-forwarded-for forjado não zera o contador', async () => {
  await errarCincoVezes(IP_A);

  const res = await entrar(acesso, ADMIN.email, ADMIN.senha, {
    ip: IP_A,
    headers: { 'x-forwarded-for': '198.51.100.99', 'x-real-ip': '198.51.100.99' },
  });

  assert.equal(res.status, 429);
});

test('15 minutos sem tentativas liberam o IP de novo', async () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T12:00:00Z') });
  try {
    await errarCincoVezes(IP_A);
    mock.timers.tick(14 * 60 * 1000);
    assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: IP_A })).status, 429);

    mock.timers.tick(60 * 1000 + 1);

    assert.equal((await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: IP_A })).status, 200);
  } finally {
    mock.timers.reset();
  }
});

test('o bloqueio grava login_bloqueado em Eventos, com o IP e a espera', async () => {
  await errarCincoVezes(IP_A);
  await entrar(acesso, ADMIN.email, ADMIN.senha, { ip: IP_A });

  const evento = await cliente.eventos.findFirstOrThrow({ where: { tipo: 'login_bloqueado' } });
  assert.deepEqual([evento.entidade, evento.entidadeId, evento.ator], ['Acesso', IP_A, 'sistema']);
  const { esperaSeg } = evento.dados as { esperaSeg: number };
  assert.ok(esperaSeg > 0 && esperaSeg <= 15 * 60);
  assert.equal(await cliente.eventos.count({ where: { tipo: 'login_falhou' } }), 5);
});
