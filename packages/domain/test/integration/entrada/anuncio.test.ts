import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead } from '../conversa.ts';
import { criarDb, relogioFixo } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let canal: Awaited<ReturnType<typeof criarCanal>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  relogio = relogioFixo(T0);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function cadastrarAnuncio(sourceId: string, produtoId: string) {
  const { rows } = await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
    [sourceId, produtoId],
  );
  return rows[0].id as string;
}

async function atribuicoes() {
  return (await pool.query(`SELECT * FROM "AtribuicoesAnuncio" ORDER BY "dataReferral"`)).rows;
}

test('referral de anúncio cadastrado grava a atribuição e aponta a conversa para ela e para o produto', async () => {
  const anuncioId = await cadastrarAnuncio('ad-1', canal.produtoId);
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-1', ctwaClid: 'clid-1' } });

  const [a] = await atribuicoes();
  assert.equal(a.anuncioId, anuncioId);
  assert.equal(a.sourceId, 'ad-1');
  assert.equal(a.ctwaClid, 'clid-1');
  assert.equal(a.dataReferral.getTime(), T0.getTime());
  const c = await conversaDoLead(pool);
  assert.equal(a.conversaId, c.id);
  assert.equal(c.atribuicaoAtivaId, a.id);
  assert.equal(c.produtoAtivoId, canal.produtoId);
});

test('o título e o corpo do referral ficam na atribuição, e o referral sem eles grava vazio', async () => {
  await receberTexto(db, relogio, 'vi o anúncio', {
    referral: { sourceId: 'ad-1', titulo: 'Joy Lapa', corpo: 'A 5 minutos da estação' },
  });
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'vi outro', { referral: { sourceId: 'ad-2' } });
  assert.deepEqual(
    (await atribuicoes()).map((a) => ({ titulo: a.titulo, corpo: a.corpo })),
    [
      { titulo: 'Joy Lapa', corpo: 'A 5 minutos da estação' },
      { titulo: null, corpo: null },
    ],
  );
});

test('a primeira mensagem de um anúncio não grava evento; o anúncio novo de quem já conversou grava (A47)', async () => {
  const eventos = async () =>
    (
      await pool.query(
        `SELECT e."eventName", e.status, a."sourceId"
           FROM "EventosMeta" e JOIN "AtribuicoesAnuncio" a ON a.id = e."atribuicaoId"
          ORDER BY e.destino, e."createdAt"`,
      )
    ).rows.map((e) => [e.eventName, e.status, e.sourceId]);
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-1', ctwaClid: 'clid-1' } });
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'vi outro', { referral: { sourceId: 'ad-2', ctwaClid: 'clid-2' } });
  assert.deepEqual(await eventos(), []);

  // A data basta: a marca pode ter voltado a falso depois.
  await pool.query(`UPDATE "Conversas" SET "dataConversaReal" = now(), "conversaReal" = false`);
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'e esse?', { referral: { sourceId: 'ad-3' } });
  assert.deepEqual(await eventos(), [
    // Sem ctwa_clid, o de mensagens não é enviável.
    ['LeadSubmitted', 'nao_enviavel', 'ad-3'],
    ['ViewContent', 'pendente', 'ad-3'],
  ]);
});

test('o anúncio novo de quem a equipe mandou de volta para a Triagem não grava evento (A49)', async () => {
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-1', ctwaClid: 'clid-1' } });
  await pool.query(`UPDATE "Conversas" SET "dataConversaReal" = now(), "dataEnvioTriagem" = now()`);
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'e esse?', { referral: { sourceId: 'ad-2', ctwaClid: 'clid-2' } });
  assert.equal((await pool.query(`SELECT 1 FROM "EventosMeta"`)).rowCount, 0);
});

test('anúncio desconhecido nasce sem produto, e a conversa fica sem produto ativo', async () => {
  await receberTexto(db, relogio, 'oi', { referral: { sourceId: 'ad-novo' } });
  const { rows } = await pool.query(`SELECT "sourceId", "produtoId" FROM "AnunciosMeta"`);
  assert.deepEqual(rows, [{ sourceId: 'ad-novo', produtoId: null }]);
  const [a] = await atribuicoes();
  assert.equal(a.ctwaClid, null, 'posicionamento Status não traz ctwa_clid');
  const c = await conversaDoLead(pool);
  assert.equal(c.atribuicaoAtivaId, a.id);
  assert.equal(c.produtoAtivoId, null);
});

test('um referral novo na mesma conversa vira a atribuição ativa', async () => {
  const { rows } = await pool.query(
    `INSERT INTO "Produtos" (id, "tenantId", nome, status, "financiamentosAceitos", "regioesAtendidas", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'Outro Produto', 'ativo', '{}', '{}', now()) RETURNING id`,
    [canal.tenantId],
  );
  const outroProduto = rows[0].id as string;
  await cadastrarAnuncio('ad-1', canal.produtoId);
  await cadastrarAnuncio('ad-2', outroProduto);

  await receberTexto(db, relogio, 'oi', { referral: { sourceId: 'ad-1', ctwaClid: 'clid-1' } });
  relogio.avancar(3600_000);
  await receberTexto(db, relogio, 'e esse outro?', { referral: { sourceId: 'ad-2', ctwaClid: 'clid-2' } });
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'sem referral não muda nada');

  const lista = await atribuicoes();
  assert.equal(lista.length, 2);
  const c = await conversaDoLead(pool);
  assert.equal(c.atribuicaoAtivaId, lista[1].id);
  assert.equal(c.produtoAtivoId, outroProduto);
});

test('anúncio de produto que não está ativo não vira o produto ativo da conversa (A24)', async () => {
  await pool.query(`UPDATE "Produtos" SET status = 'rascunho' WHERE id = $1`, [canal.produtoId]);
  await cadastrarAnuncio('ad-1', canal.produtoId);
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-1' } });
  const c = await conversaDoLead(pool);
  assert.ok(c.atribuicaoAtivaId, 'a atribuição é gravada mesmo assim, para a Meta e para a equipe');
  assert.equal(c.produtoAtivoId, null);
});
