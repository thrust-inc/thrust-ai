import type { Db } from './db.ts';

/** Health check: o banco responde. */
export async function verificarBanco(db: Db): Promise<boolean> {
  try {
    await db.pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
