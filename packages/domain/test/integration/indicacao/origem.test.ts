// Produto de origem da conversa (A37): o do anúncio pelo qual o lead chegou. A regra de indicação
// é a dele, e não a do produto ativo.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead } from '../conversa.ts';
import { criarDb, relogioFixo, CTX_AGENTE, definirProdutoAtivo } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let canal: Awaited<ReturnType<typeof criarCanal>>;
let outroProduto: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  relogio = relogioFixo(T0);
  outroProduto = (
    await pool.query(
      `INSERT INTO "Produtos" (id, "tenantId", nome, status, "financiamentosAceitos", "regioesAtendidas", "updatedAt")
       VALUES (gen_random_uuid(), $1, 'Outro Produto', 'ativo', '{}', '{}', now()) RETURNING id`,
      [canal.tenantId],
    )
  ).rows[0].id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const cadastrarAnuncio = (sourceId: string, produtoId: string) =>
  pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now())`,
    [sourceId, produtoId],
  );
const chegarPor = async (sourceId: string) => {
  await receberTexto(db, relogio, 'oi', { referral: { sourceId } });
  relogio.avancar(60_000);
};
const entrarNoProduto = async (produtoId: string) => {
  const { id } = await conversaDoLead(pool);
  return db.cliente(CTX_AGENTE).$transaction((tx) => definirProdutoAtivo(tx, { conversaId: id, produtoId }, relogio));
};

test('o anúncio com produto grava a origem da conversa', async () => {
  await cadastrarAnuncio('ad-1', canal.produtoId);
  await chegarPor('ad-1');
  const c = await conversaDoLead(pool);
  assert.equal(c.produtoOrigemId, canal.produtoId);
  assert.equal(c.produtoAtivoId, canal.produtoId);
});

test('o lead que chega por outro anúncio com produto troca de origem', async () => {
  await cadastrarAnuncio('ad-1', canal.produtoId);
  await cadastrarAnuncio('ad-2', outroProduto);
  await chegarPor('ad-1');
  await chegarPor('ad-2');
  assert.equal((await conversaDoLead(pool)).produtoOrigemId, outroProduto);
});

test('o anúncio sem produto não apaga a origem que já existe', async () => {
  await cadastrarAnuncio('ad-1', canal.produtoId);
  await chegarPor('ad-1');
  await chegarPor('ad-desconhecido');
  const c = await conversaDoLead(pool);
  assert.equal(c.produtoOrigemId, canal.produtoId);
  assert.equal(c.produtoAtivoId, canal.produtoId);
});

test('o anúncio de produto que não está ativo não grava a origem (A24)', async () => {
  await pool.query(`UPDATE "Produtos" SET status = 'rascunho' WHERE id = $1`, [outroProduto]);
  await cadastrarAnuncio('ad-2', outroProduto);
  await chegarPor('ad-2');
  assert.equal((await conversaDoLead(pool)).produtoOrigemId, null);

  // E também não troca a origem que já existe.
  await cadastrarAnuncio('ad-1', canal.produtoId);
  await chegarPor('ad-1');
  await chegarPor('ad-2');
  assert.equal((await conversaDoLead(pool)).produtoOrigemId, canal.produtoId);
});

test('lead sem origem: o primeiro produto em que ele entra vira a origem', async () => {
  await receberTexto(db, relogio, 'oi');
  assert.equal((await conversaDoLead(pool)).produtoOrigemId, null);
  assert.equal(await entrarNoProduto(outroProduto), true);
  const c = await conversaDoLead(pool);
  assert.equal(c.produtoAtivoId, outroProduto);
  assert.equal(c.produtoOrigemId, outroProduto);
});

test('a indicação aceita troca o produto ativo e não troca a origem', async () => {
  await cadastrarAnuncio('ad-1', canal.produtoId);
  await chegarPor('ad-1');
  assert.equal(await entrarNoProduto(outroProduto), true);
  const c = await conversaDoLead(pool);
  assert.equal(c.produtoAtivoId, outroProduto);
  assert.equal(c.produtoOrigemId, canal.produtoId);
});
