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

const codigos = (r: Awaited<ReturnType<typeof resolver>>) => r.personas.map((p) => p.codigo);

test('anúncio cadastrado dá produto, gancho e a persona que a campanha mirava, como dado (A31)', async () => {
  await atribuir('ficticio-aurora-01', aurora);
  const r = await resolver();
  assert.equal(r.produto?.id, aurora);
  assert.equal(r.personaDoAnuncio, 'primeiro_imovel');
  assert.equal(r.gancho, 'troque o aluguel por um apartamento seu');
  assert.equal(r.anuncio?.nome, 'primeiro_imovel_c01');
});

test('todas as personas ativas do produto vão ao contexto, com a padrão primeiro (A31)', async () => {
  await atribuir('ficticio-aurora-01', aurora);
  assert.deepEqual(codigos(await resolver()), ['padrao', 'familia_crescendo', 'primeiro_imovel']);
  assert.deepEqual(
    (await resolver()).personas.map((p) => p.padrao),
    [true, false, false],
  );

  await pool.query(`UPDATE "PerfisComprador" SET status = 'pausada' WHERE codigo = 'familia_crescendo'`);
  assert.deepEqual(codigos(await resolver()), ['padrao', 'primeiro_imovel'], 'a pausada não vai');
});

test('sem gancho no anúncio, vale o gancho padrão da persona do anúncio', async () => {
  await atribuir('ficticio-aurora-02', aurora);
  const r = await resolver();
  assert.equal(r.personaDoAnuncio, 'familia_crescendo');
  assert.equal(r.gancho, 'dois dormitórios com varanda e lazer para as crianças');
});

test('anúncio sem persona não tem persona do anúncio', async () => {
  await atribuir('ficticio-aurora-03', aurora);
  const r = await resolver();
  assert.equal(r.personaDoAnuncio, null);
  assert.equal(codigos(r).length, 3);
});

test('persona pausada não conta como persona do anúncio', async () => {
  await pool.query(`UPDATE "PerfisComprador" SET status = 'pausada' WHERE codigo = 'primeiro_imovel'`);
  await atribuir('ficticio-aurora-01', aurora);
  const r = await resolver();
  assert.equal(r.personaDoAnuncio, null);
  assert.equal(r.gancho, 'troque o aluguel por um apartamento seu', 'o gancho do criativo continua valendo');
});

test('anúncio desconhecido: sem produto nem personas', async () => {
  await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "updatedAt") VALUES (gen_random_uuid(), 'ad-novo', now())`,
  );
  await atribuir('ad-novo', null);
  const r = await resolver();
  assert.deepEqual([r.produto, r.personas, r.personaDoAnuncio, r.gancho], [null, [], null, null]);
});

test('anúncio de produto que não está ativo é tratado como desconhecido (A24)', async () => {
  await pool.query(`UPDATE "Produtos" SET status = 'pausado' WHERE id = $1`, [aurora]);
  await atribuir('ficticio-aurora-01', aurora);
  const r = await resolver();
  assert.deepEqual([r.produto, r.personas, r.personaDoAnuncio, r.gancho], [null, [], null, null]);
});

test('quando o lead troca de produto, valem as personas do novo, sem a persona nem o gancho do anúncio antigo', async () => {
  await atribuir('ficticio-aurora-01', mirante);
  const r = await resolver();
  assert.equal(r.produto?.id, mirante);
  assert.deepEqual(codigos(r), ['padrao', 'executivo_transferido', 'investidor_temporada']);
  assert.equal(r.personaDoAnuncio, null);
  assert.equal(r.gancho, null);
  assert.equal(r.anuncio?.nome, 'primeiro_imovel_c01', 'o anúncio que o lead viu continua no contexto');
});

test('sem anúncio, o produto ativo da conversa traz as personas dele, sem persona do anúncio', async () => {
  await atribuir(null, mirante);
  const r = await resolver();
  assert.equal(codigos(r)[0], 'padrao');
  assert.equal(r.personaDoAnuncio, null);
  assert.equal(r.anuncio, null);
});

test('as personas vão ao contexto sem código de categoria nem de tipologia', async () => {
  await atribuir('ficticio-mirante-01', mirante);
  const persona = (await resolver()).personas.find((p) => p.codigo === 'investidor_temporada')!;
  assert.deepEqual(persona.categoriasElegiveis, ['todas as unidades']);
  assert.deepEqual(persona.tipologiasFoco, ['Studio']);
  assert.equal(persona.rotuloAtendente, 'especialista de investimentos', 'a persona sobrepõe o rótulo do produto');
  assert.match(persona.instrucoesPorPolitica.composicao_renda ?? '', /uma pessoa só/);
});
