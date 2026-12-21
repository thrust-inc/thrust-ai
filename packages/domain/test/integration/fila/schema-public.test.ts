// O banco de dev do App Platform (preview): o usuário do app cria tabelas e funções no public,
// mas não tem CREATE no banco, e o Graphile não consegue criar o schema dele. Aqui o mesmo cenário
// num banco à parte, com um papel sem CREATE no banco.
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { URL_TESTE } from '../banco.ts';
import { criarDb, enfileirar, existeJob, instalarFila, CTX_SISTEMA, type Db } from '../../../src/index.ts';

const BANCO = 'thrust_test_fila_public';
const PAPEL = 'thrust_test_sem_create';

const urlComo = (banco: string, papel?: string) => {
  const url = new URL(URL_TESTE);
  url.pathname = `/${banco}`;
  if (papel) {
    url.username = papel;
    url.password = 'senha';
  }
  return url.toString();
};

/** Uma instrução por vez: CREATE e DROP DATABASE não rodam dentro de transação. */
async function comAdmin(banco: string, instrucoes: string[]) {
  const c = new pg.Client({ connectionString: urlComo(banco) });
  await c.connect();
  try {
    for (const sql of instrucoes) await c.query(sql);
  } finally {
    await c.end();
  }
}

let pool: pg.Pool;
let db: Db;
const schemaAntes = process.env.GRAPHILE_WORKER_SCHEMA;

before(async () => {
  await comAdmin('postgres', [
    `DROP DATABASE IF EXISTS ${BANCO} WITH (FORCE)`,
    `DROP ROLE IF EXISTS ${PAPEL}`,
    `CREATE ROLE ${PAPEL} LOGIN PASSWORD 'senha'`,
    `CREATE DATABASE ${BANCO}`,
  ]);
  await comAdmin(BANCO, [
    `REVOKE CREATE ON DATABASE ${BANCO} FROM PUBLIC`,
    `GRANT USAGE, CREATE ON SCHEMA public TO ${PAPEL}`,
  ]);
  pool = new pg.Pool({ connectionString: urlComo(BANCO, PAPEL), max: 3 });
  db = criarDb(pool);
  process.env.GRAPHILE_WORKER_SCHEMA = 'public';
});

after(async () => {
  if (schemaAntes === undefined) delete process.env.GRAPHILE_WORKER_SCHEMA;
  else process.env.GRAPHILE_WORKER_SCHEMA = schemaAntes;
  await db?.fechar();
  await comAdmin('postgres', [`DROP DATABASE IF EXISTS ${BANCO} WITH (FORCE)`, `DROP ROLE IF EXISTS ${PAPEL}`]);
});

test('o papel não cria schema, como o usuário do banco de dev', async () => {
  await assert.rejects(pool.query('CREATE SCHEMA qualquer'), /permission denied for database/);
});

test('a fila instala no public sem criar schema, e instalar de novo não muda nada', async () => {
  await instalarFila(pool, 'public');
  await instalarFila(pool, 'public');
  const { rows } = await pool.query(
    `SELECT to_regclass('public._private_jobs') AS jobs, to_regclass('public.migrations') AS m`,
  );
  assert.deepEqual(rows[0], { jobs: '_private_jobs', m: 'migrations' });
});

test('com GRAPHILE_WORKER_SCHEMA=public, enfileirar e existeJob usam o public', async () => {
  await db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    await enfileirar(tx, 'ping', { mensagemId: 'm1' }, { jobKey: 'ping:m1' });
  });
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM public._private_jobs`);
  assert.equal(rows[0].n, 1);
  const tx = db.cliente(CTX_SISTEMA);
  assert.equal(await existeJob(tx, { task: 'ping', key: 'ping:m1' }), true);
  assert.equal(await existeJob(tx, { task: 'ping', payload: { mensagemId: 'm1' } }), true);
  assert.equal(await existeJob(tx, { task: 'ping', key: 'ping:outro' }), false);
});
