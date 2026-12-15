// Banco local das evals: o agente roda nele, e ele é apagado a cada caso. Para não apagar outro
// banco por engano, como o de resultados numa troca de URLs, o runner só aceita um banco local, com o
// nome terminado em _evals.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runMigrations } from 'graphile-worker';

const raizDomain = fileURLToPath(new URL('../../domain', import.meta.url));
const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function conferirUrlEvals(url: string): void {
  const u = new URL(url);
  if (!HOSTS_LOCAIS.has(u.hostname)) {
    throw new Error(`o banco das evals é apagado a cada caso e precisa ser local (veio o host "${u.hostname}")`);
  }
  const nome = u.pathname.replace(/^\//, '');
  if (!nome.endsWith('_evals')) {
    throw new Error(
      `o banco das evals é apagado a cada caso, e o nome dele precisa terminar em _evals (veio "${nome}")`,
    );
  }
}

/** Cria o banco se faltar, apaga tudo e aplica as migrations do Prisma e do Graphile. */
export async function prepararBanco(url: string): Promise<void> {
  conferirUrlEvals(url);
  const alvo = new URL(url);
  const nome = alvo.pathname.slice(1);
  const servidor = new URL(url);
  servidor.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: servidor.toString() });
  await admin.connect();
  try {
    const existe = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [nome]);
    if (!existe.rowCount) await admin.query(`CREATE DATABASE "${nome.replaceAll('"', '')}"`);
  } finally {
    await admin.end();
  }
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query(
    'DROP SCHEMA IF EXISTS graphile_worker CASCADE; DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;',
  );
  await c.end();
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: raizDomain,
    env: { ...process.env, DATABASE_URL_DIRECT: url },
    stdio: 'pipe',
  });
  await runMigrations({ connectionString: url, logger: undefined });
}

/** Apaga os dados entre os casos, sem refazer o schema. */
export async function limparBanco(pool: pg.Pool): Promise<void> {
  conferirUrlEvals(pool.options.connectionString ?? '');
  const { rows: atual } = await pool.query<{ nome: string }>('SELECT current_database() AS nome');
  if (!atual[0]?.nome.endsWith('_evals')) throw new Error(`limparBanco recusou o banco "${atual[0]?.nome}"`);
  const { rows } = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
  );
  const tabelas = rows.map((r) => `"${r.tablename}"`).join(', ');
  await pool.query(`
    BEGIN;
    ALTER TABLE "Eventos" DISABLE TRIGGER ALL;
    TRUNCATE ${tabelas} CASCADE;
    ALTER TABLE "Eventos" ENABLE TRIGGER ALL;
    DELETE FROM graphile_worker._private_jobs;
    COMMIT;
  `);
}
