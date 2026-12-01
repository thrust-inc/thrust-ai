import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarDb, enfileirar, CTX_SISTEMA } from '../../../src/index.ts';

const observador = novoPool(1);
const db = criarDb(novoPool());
const contarJobs = async () =>
  (await observador.query(`SELECT count(*)::int AS n FROM graphile_worker.jobs WHERE task_identifier = 'ping'`)).rows[0]
    .n as number;

before(recriarBanco);
beforeEach(() => limparTabelas(observador));
after(async () => {
  await observador.end();
  await db.fechar();
});

test('add_job numa transação desfeita não cria job', async () => {
  await assert.rejects(
    db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
      await enfileirar(tx, 'ping', { n: 1 });
      throw new Error('desfaz');
    }),
    /desfaz/,
  );
  assert.equal(await contarJobs(), 0);
});

test('add_job numa transação confirmada cria job, visível só depois do commit', async () => {
  await db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    await enfileirar(tx, 'ping', { n: 1 });
    assert.equal(await contarJobs(), 0, 'outra conexão não enxerga o job antes do commit');
  });
  assert.equal(await contarJobs(), 1);
});

test('enfileirar grava prioridade, run_at e job_key', async () => {
  const runAt = new Date('2030-01-01T12:00:00Z');
  await db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    await enfileirar(tx, 'ping', { n: 2 }, { prioridade: 10, runAt, jobKey: 'conversa:1', jobKeyMode: 'replace' });
  });
  // A view graphile_worker.jobs não expõe o payload, então a leitura vai às tabelas internas.
  const { rows } = await observador.query(
    `SELECT j.priority, j.run_at, j.key, j.payload
       FROM graphile_worker._private_jobs j
       JOIN graphile_worker._private_tasks t ON t.id = j.task_id
      WHERE t.identifier = 'ping'`,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].priority, 10);
  assert.equal(new Date(rows[0].run_at).toISOString(), runAt.toISOString());
  assert.equal(rows[0].key, 'conversa:1');
  assert.deepEqual(rows[0].payload, { n: 2 });
});
