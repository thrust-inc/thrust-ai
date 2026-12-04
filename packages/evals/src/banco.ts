// Banco local das evals: o agente roda nele, e ele é apagado a cada caso. Para não apagar outro
// banco por engano, o nome dele precisa terminar em _evals.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runMigrations } from 'graphile-worker';

const raizDomain = fileURLToPath(new URL('../../domain', import.meta.url));

export function conferirUrlEvals(url: string): void {
  const nome = new URL(url).pathname.replace(/^\//, '');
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
