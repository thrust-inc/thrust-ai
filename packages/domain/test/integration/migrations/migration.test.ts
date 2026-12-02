import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, novoPool } from '../banco.ts';

test('a migration aplica do zero num banco vazio', async () => {
  await recriarBanco();
  const pool = novoPool(1);
  try {
    const tabelas = await pool.query(
      `SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`,
    );
    assert.equal(tabelas.rows[0].n, 32);

    const parciais = await pool.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE '%WHERE%' ORDER BY indexname`,
    );
    assert.deepEqual(
      parciais.rows.map((r) => r.indexname),
      [
        'Mensagens_conversaId_enviando_key',
        'PerfisComprador_produtoId_padrao_key',
        'Turns_conversaId_pendente_key',
        'Turns_conversaId_rodando_key',
        'Visitas_leadId_produtoId_agendada_key',
      ],
    );

    const graphile = await pool.query(`SELECT 1 FROM pg_namespace WHERE nspname = 'graphile_worker'`);
    assert.equal(graphile.rowCount, 1);
  } finally {
    await pool.end();
  }
});
