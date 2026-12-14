// Schema do portão de triagem (A46): as chaves nascem desligadas e só ligam com a pergunta escrita, e
// as conversas que já existiam ficam fora dele.
import { readFile } from 'node:fs/promises';
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';

const pool = novoPool();
let base: Awaited<ReturnType<typeof criarBase>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
});
after(() => pool.end());

test('a conversa nova nasce pendente, e as chaves do produto e do número, desligadas', async () => {
  const c = (await pool.query(`SELECT "etapaPortao", "tentativasPortao" FROM "Conversas"`)).rows[0];
  assert.deepEqual(c, { etapaPortao: 'pendente', tentativasPortao: 0 });
  for (const tabela of ['Produtos', 'WaAccounts']) {
    assert.equal((await pool.query(`SELECT portao FROM "${tabela}"`)).rows[0].portao, false, tabela);
  }
});

test('a chave só liga com a pergunta preenchida, no produto e no número', async () => {
  for (const [tabela, id] of [
    ['Produtos', base.produtoId],
    ['WaAccounts', base.waAccountId],
  ] as const) {
    for (const pergunta of [null, '  ']) {
      await assert.rejects(
        pool.query(`UPDATE "${tabela}" SET portao = true, "perguntaPortao" = $2 WHERE id = $1`, [id, pergunta]),
        /portao_com_pergunta/,
      );
    }
    await pool.query(`UPDATE "${tabela}" SET portao = true, "perguntaPortao" = 'Para morar?' WHERE id = $1`, [id]);
    await assert.rejects(pool.query(`UPDATE "${tabela}" SET "perguntaPortao" = NULL WHERE id = $1`, [id]));
  }
});

test('a migration abre o portão das conversas que já existiam', async () => {
  const sql = await readFile(
    new URL('../../../prisma/migrations/20261214020000_portao_de_triagem/migration.sql', import.meta.url),
    'utf8',
  );
  // A coluna nasce com o padrão aberto, que vale para as linhas antigas, e só depois vira pendente.
  assert.match(sql, /"etapaPortao" "EtapaPortao" NOT NULL DEFAULT 'aberto'[\s\S]*SET DEFAULT 'pendente'/);
});
