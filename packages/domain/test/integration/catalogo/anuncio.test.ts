import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  lerArquivoProduto,
  importarProduto,
  resolverAnuncio,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const arquivo = (nome: string) => lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto(nome), 'utf8')));
let aurora: string;
let mirante: string;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  aurora = (await importarProduto(db, arquivo('ficticio-jardim-aurora.json'), relogio)).produtoId;
  mirante = (await importarProduto(db, arquivo('ficticio-mirante-do-rio.json'), relogio)).produtoId;
  const um = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];
  const wa = await um(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'w', 'p', now()) RETURNING id`,
  );
  const lead = await um(
    `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511', now()) RETURNING id`,
  );
  conversaId = (
    await um(
      `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
      [lead.id, wa.id],
    )
  ).id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** Aponta a conversa para o anúncio, como o atribuirAnuncio faz, e opcionalmente para um produto ativo. */
async function atribuir(sourceId: string | null, produtoAtivoId: string | null) {
  let atribuicaoId: string | null = null;
  if (sourceId) {
    const { rows } = await pool.query(
      `INSERT INTO "AtribuicoesAnuncio" (id, "conversaId", "anuncioId", "sourceId", "dataReferral", "updatedAt")
       SELECT gen_random_uuid(), $1, id, "sourceId", now(), now() FROM "AnunciosMeta" WHERE "sourceId" = $2 RETURNING id`,
      [conversaId, sourceId],
    );
    atribuicaoId = rows[0].id;
  }
  await pool.query(`UPDATE "Conversas" SET "atribuicaoAtivaId" = $2, "produtoAtivoId" = $3 WHERE id = $1`, [
    conversaId,
    atribuicaoId,
    produtoAtivoId,
  ]);
}
const resolver = () => resolverAnuncio(db.cliente(CTX_AGENTE), conversaId);

test('anúncio cadastrado dá produto, persona e gancho', async () => {
  await atribuir('ficticio-aurora-01', aurora);
  const r = await resolver();
  assert.equal(r.produto?.id, aurora);
  assert.equal(r.persona?.codigo, 'primeiro_imovel');
  assert.equal(r.personaDaCampanha, true);
  assert.equal(r.gancho, 'troque o aluguel por um apartamento seu');
  assert.equal(r.anuncio?.nome, 'primeiro_imovel_c01');
});

test('sem gancho no anúncio, vale o gancho padrão da persona', async () => {
  await atribuir('ficticio-aurora-02', aurora);
  const r = await resolver();
  assert.equal(r.persona?.codigo, 'familia_crescendo');
  assert.equal(r.gancho, 'dois dormitórios com varanda e lazer para as crianças');
});

test('anúncio sem persona usa a persona padrão do produto', async () => {
  await atribuir('ficticio-aurora-03', aurora);
  const r = await resolver();
  assert.equal(r.persona?.codigo, 'padrao');
  assert.equal(r.personaDaCampanha, false);
});

test('persona pausada cai na persona padrão', async () => {
  await pool.query(`UPDATE "PerfisComprador" SET status = 'pausada' WHERE codigo = 'primeiro_imovel'`);
  await atribuir('ficticio-aurora-01', aurora);
  const r = await resolver();
  assert.equal(r.persona?.codigo, 'padrao');
  assert.equal(r.gancho, 'troque o aluguel por um apartamento seu', 'o gancho do criativo continua valendo');
});

test('anúncio desconhecido: sem produto nem persona', async () => {
  await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "updatedAt") VALUES (gen_random_uuid(), 'ad-novo', now())`,
  );
  await atribuir('ad-novo', null);
  const r = await resolver();
  assert.deepEqual([r.produto, r.persona, r.gancho], [null, null, null]);
});

test('anúncio de produto que não está ativo é tratado como desconhecido (A24)', async () => {
  await pool.query(`UPDATE "Produtos" SET status = 'pausado' WHERE id = $1`, [aurora]);
  await atribuir('ficticio-aurora-01', aurora);
  const r = await resolver();
  assert.deepEqual([r.produto, r.persona, r.gancho], [null, null, null]);
});

test('quando o lead troca de produto, vale a persona padrão do novo, sem o gancho do anúncio antigo', async () => {
  await atribuir('ficticio-aurora-01', mirante);
  const r = await resolver();
  assert.equal(r.produto?.id, mirante);
  assert.equal(r.persona?.codigo, 'padrao');
  assert.equal(r.gancho, null);
  assert.equal(r.anuncio?.nome, 'primeiro_imovel_c01', 'o anúncio que o lead viu continua no contexto');
});

test('sem anúncio, o produto ativo da conversa usa a persona padrão', async () => {
  await atribuir(null, mirante);
  const r = await resolver();
  assert.equal(r.persona?.codigo, 'padrao');
  assert.equal(r.anuncio, null);
});

test('a persona vai ao contexto sem código de categoria nem de tipologia', async () => {
  await atribuir('ficticio-mirante-01', mirante);
  const r = await resolver();
  assert.equal(r.persona?.codigo, 'investidor_temporada');
  assert.deepEqual(r.persona?.categoriasElegiveis, ['todas as unidades']);
  assert.deepEqual(r.persona?.tipologiasFoco, ['Studio']);
  assert.equal(r.persona?.rotuloAtendente, 'especialista de investimentos', 'a persona sobrepõe o rótulo do produto');
  assert.match(r.persona?.instrucoesPorPolitica.composicao_renda ?? '', /uma pessoa só/);
});
