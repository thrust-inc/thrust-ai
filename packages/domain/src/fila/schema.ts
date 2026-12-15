// Schema da fila do Graphile Worker. Na produção, no local e nos testes, é o graphile_worker. O
// preview usa o banco de dev do App Platform, onde o usuário do app não cria schemas: lá a fila fica
// no public (GRAPHILE_WORKER_SCHEMA=public).
import type pg from 'pg';
import { runMigrations } from 'graphile-worker';

export const SCHEMA_FILA_PADRAO = 'graphile_worker';

/** O schema entra no SQL como identificador, sem aspas: só nomes simples passam. */
export function lerSchemaFila(env: NodeJS.ProcessEnv = process.env): string {
  const schema = env.GRAPHILE_WORKER_SCHEMA || SCHEMA_FILA_PADRAO;
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) {
    throw new Error(`GRAPHILE_WORKER_SCHEMA inválido: "${schema}" (só letras minúsculas, números e sublinhado)`);
  }
  return schema;
}

/**
 * Aplica as migrations do Graphile no schema. A instalação dele começa com `create schema if not
 * exists`, e o Postgres exige CREATE no banco mesmo com o schema já existindo. Quando o schema já
 * existe (o public), a tabela de migrations do Graphile é criada antes, igual à dele: com ela, o
 * Graphile pula a instalação e só aplica as migrations.
 */
export async function instalarFila(pool: pg.Pool, schema: string = lerSchemaFila()): Promise<void> {
  const existe = await pool.query('SELECT 1 FROM pg_namespace WHERE nspname = $1', [schema]);
  if (existe.rowCount) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ${schema}.migrations (
        id int PRIMARY KEY,
        ts timestamptz DEFAULT now() NOT NULL,
        breaking boolean NOT NULL DEFAULT false
      )`);
  }
  await runMigrations({ pgPool: pool, schema, logger: undefined });
}
