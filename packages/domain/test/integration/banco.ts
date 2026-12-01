// Utilitários dos testes de integração: banco thrust_test recriado do zero.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { runMigrations } from 'graphile-worker';

export const URL_TESTE = process.env.DATABASE_URL_TEST ?? '';
if (!URL_TESTE) throw new Error('DATABASE_URL_TEST não definida (veja .env.example)');

const raizDomain = fileURLToPath(new URL('../..', import.meta.url));

/** Apaga tudo e aplica as migrations do Prisma e do Graphile. */
export async function recriarBanco(): Promise<void> {
  const c = new pg.Client({ connectionString: URL_TESTE });
  await c.connect();
  await c.query(
    'DROP SCHEMA IF EXISTS graphile_worker CASCADE; DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;',
  );
  await c.end();
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: raizDomain,
    env: { ...process.env, DATABASE_URL_DIRECT: URL_TESTE },
    stdio: 'pipe',
  });
  await runMigrations({ connectionString: URL_TESTE, logger: undefined });
}

/** Limpa os dados entre testes, sem refazer o schema. */
export async function limparTabelas(pool: pg.Pool): Promise<void> {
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

export function novoPool(max = 5): pg.Pool {
  return new pg.Pool({ connectionString: URL_TESTE, max });
}
