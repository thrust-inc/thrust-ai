import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { inserirMensagemSaida } from '../fixtures.ts';
import { criarCanal, receberTexto, jobsDa, apagarJobs, conversaDoLead, turnsDa } from '../conversa.ts';
import { criarDb, relogioFixo, executarManutencao } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  await apagarJobs(pool);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

test('mensagem enviando com a lease vencida vira incerta, e a próxima pendente é enfileirada', async () => {
  const enviando = await inserirMensagemSaida(pool, conversaId, 'enviando', new Date(T0.getTime() + 1000));
  await pool.query(`UPDATE "Mensagens" SET "lockedUntil" = $1 WHERE id = $2`, [
    new Date(T0.getTime() + 61_000),
    enviando,
  ]);
  const proxima = await inserirMensagemSaida(pool, conversaId, 'pendente', new Date(T0.getTime() + 2000));

  relogio.avancar(62_000);
  await executarManutencao(db, relogio);

  const { rows } = await pool.query(`SELECT id, status FROM "Mensagens" WHERE direcao = 'saida' ORDER BY "createdAt"`);
  assert.deepEqual(
    rows.map((r) => r.status),
    ['incerta', 'pendente'],
  );
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: proxima }],
  );
});

test('Turn pendente vencido há mais de 2 min sem job ganha um job rodarTurno', async () => {
  const [turn] = await turnsDa(pool, conversaId);
  relogio.avancar(turn.runAt.getTime() - T0.getTime() + 60_000);
  await executarManutencao(db, relogio);
  assert.equal((await jobsDa(pool, 'rodarTurno')).length, 0, 'com menos de 2 min, o job ainda pode estar a caminho');

  relogio.avancar(61_000);
  await executarManutencao(db, relogio);
  const jobs = await jobsDa(pool, 'rodarTurno');
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0]!.payload, { conversaId });

  await executarManutencao(db, relogio);
  assert.equal((await jobsDa(pool, 'rodarTurno')).length, 1, 'com o job na fila, não cria outro');
});

test('mensagem pendente parada há mais de 2 min sem job ganha um job enviarMensagem', async () => {
  const pendente = await inserirMensagemSaida(pool, conversaId, 'pendente', T0);
  relogio.avancar(121_000);
  await executarManutencao(db, relogio);
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: pendente }],
  );
  await executarManutencao(db, relogio);
  assert.equal((await jobsDa(pool, 'enviarMensagem')).length, 1, 'com o job na fila, não cria outro');
});
