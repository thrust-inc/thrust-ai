// Sincronização dos anúncios (A41): o que a Meta lista vira linha em AnunciosMeta, e o vínculo com
// o produto e a persona sai da convenção de nomes, pelo código de anúncio do catálogo.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead, jobsDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  lerArquivoProduto,
  importarProduto,
  sincronizarAnuncios,
  gravarAnuncioBuscado,
  type AnuncioDaMeta,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const JOY = JSON.parse(readFileSync(new URL('../../../catalogo/joy-lapa.json', import.meta.url), 'utf8'));
let relogio: ReturnType<typeof relogioFixo>;
let joyId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(T0);
  ({ produtoId: joyId } = await importarProduto(db, lerArquivoProduto(JOY), relogio));
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const PIX: AnuncioDaMeta = {
  id: 'ad-pix',
  nome: 'P1 Casal | V02 PIX de 500 reais',
  conjunto: 'P1 Casal | V02 PIX de 500 reais | 25-33 | SP Capital',
  campanha: 'JOY LAPA | P1 Casal | Conversas | Dez26',
  texto: 'Com um PIX de 500 reais você garante o seu.',
  cta: 'WHATSAPP_MESSAGE',
  mensagemPronta: null,
};
const TREM: AnuncioDaMeta = {
  id: 'ad-trem',
  nome: 'P3 Trem | V01 Cronometrei até a estação',
  conjunto: 'P3 Trem | V01 Cronometrei até a estação | 27-40 | SP Capital',
  campanha: 'JOY LAPA | P3 Trem | Conversas | Dez26',
  texto: null,
  cta: null,
  mensagemPronta: null,
};
const FORA_DO_FORMATO: AnuncioDaMeta = {
  id: 'ad-solto',
  nome: 'Anúncio 1',
  conjunto: 'Conjunto 1',
  campanha: 'Campanha de teste',
  texto: null,
  cta: null,
  mensagemPronta: null,
};

const anuncios = async () =>
  (
    await pool.query(
      `SELECT a."sourceId", a.nome, a.campanha, a.conjunto, a."textoAnuncio", a.cta, a.gancho, a."produtoId",
              p.codigo AS persona, a."sincronizadoEm", a."updatedAt"
         FROM "AnunciosMeta" a LEFT JOIN "PerfisComprador" p ON p.id = a."perfilCompradorId"
        ORDER BY a."sourceId"`,
    )
  ).rows;

test('anúncio novo é criado com o produto, a persona e o que a Meta diz dele', async () => {
  const r = await sincronizarAnuncios(db, [PIX, TREM], relogio);
  assert.deepEqual(r.semVinculo, []);
  assert.deepEqual(await anuncios(), [
    {
      sourceId: 'ad-pix',
      nome: 'V02 PIX de 500 reais',
      campanha: PIX.campanha,
      conjunto: PIX.conjunto,
      textoAnuncio: PIX.texto,
      cta: 'WHATSAPP_MESSAGE',
      gancho: null,
      produtoId: joyId,
      persona: 'casal_aluguel',
      sincronizadoEm: T0,
      updatedAt: T0,
    },
    {
      sourceId: 'ad-trem',
      nome: 'V01 Cronometrei até a estação',
      campanha: TREM.campanha,
      conjunto: TREM.conjunto,
      textoAnuncio: null,
      cta: null,
      gancho: null,
      produtoId: joyId,
      persona: 'tempo_trajeto',
      sincronizadoEm: T0,
      updatedAt: T0,
    },
  ]);
});

test('uma segunda rodada não muda nada', async () => {
  await sincronizarAnuncios(db, [PIX, TREM], relogio);
  const antes = await anuncios();
  relogio.avancar(3_600_000);
  await sincronizarAnuncios(db, [PIX, TREM], relogio);
  assert.deepEqual(await anuncios(), antes);
});

test('nome fora do formato deixa o anúncio sem vínculo, e ele sai na lista para alguém corrigir', async () => {
  const r = await sincronizarAnuncios(db, [FORA_DO_FORMATO, PIX], relogio);
  assert.deepEqual(r.semVinculo, [{ sourceId: 'ad-solto', campanha: 'Campanha de teste', nome: 'Anúncio 1' }]);
  const [solto] = (await anuncios()).filter((a) => a.sourceId === 'ad-solto');
  assert.equal(solto.produtoId, null);
  assert.equal(solto.persona, null);
  assert.equal(solto.nome, 'Anúncio 1');
});

test('o vínculo corrigido à mão não é desfeito, e só o que estava em branco é preenchido', async () => {
  const canal = await criarCanal(pool);
  await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", nome, "produtoId", gancho, "updatedAt")
     VALUES (gen_random_uuid(), 'ad-pix', 'pix_c02', $1, 'o PIX de 500', now())`,
    [canal.produtoId],
  );
  await sincronizarAnuncios(db, [PIX], relogio);
  const [a] = await anuncios();
  assert.equal(a.produtoId, canal.produtoId);
  assert.equal(a.persona, null);
  assert.equal(a.nome, 'pix_c02');
  assert.equal(a.gancho, 'o PIX de 500');
  assert.equal(a.campanha, PIX.campanha);
  assert.equal(a.textoAnuncio, PIX.texto);
});

test('source_id desconhecido enfileira a busca do anúncio, e a mensagem do lead segue para o turno', async () => {
  await criarCanal(pool);
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-pix', ctwaClid: 'clid-1' } });
  const [a] = await anuncios();
  assert.deepEqual(
    (await jobsDa(pool, 'buscarAnuncio')).map((j) => [j.payload, j.key]),
    [[{ anuncioId: (await pool.query(`SELECT id FROM "AnunciosMeta"`)).rows[0].id }, 'buscarAnuncio:ad-pix']],
  );
  assert.equal(a.produtoId, null);
  assert.equal((await jobsDa(pool, 'rodarTurno')).length, 1);

  // Outra mensagem do mesmo anúncio, ainda sem resposta da Meta, não acumula job.
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'oi?', { referral: { sourceId: 'ad-pix', ctwaClid: 'clid-2' } });
  assert.equal((await jobsDa(pool, 'buscarAnuncio')).length, 1);
});

test('anúncio já sincronizado ou com produto não enfileira busca', async () => {
  await criarCanal(pool);
  await sincronizarAnuncios(db, [PIX, FORA_DO_FORMATO], relogio);
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-pix' } });
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'vi outro', { referral: { sourceId: 'ad-solto' } });
  assert.deepEqual(await jobsDa(pool, 'buscarAnuncio'), []);
});

test('o anúncio vazio criado pela entrada é preenchido, e a conversa que esperava ganha o produto e a origem', async () => {
  await criarCanal(pool);
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-pix', ctwaClid: 'clid-1' } });
  const { id: anuncioId } = (await pool.query(`SELECT id FROM "AnunciosMeta"`)).rows[0];
  assert.equal((await conversaDoLead(pool)).produtoAtivoId, null);

  relogio.avancar(5_000);
  await gravarAnuncioBuscado(db, anuncioId, PIX, relogio);
  const [a] = await anuncios();
  assert.equal(a.produtoId, joyId);
  assert.equal(a.persona, 'casal_aluguel');
  assert.equal(a.textoAnuncio, PIX.texto);
  const c = await conversaDoLead(pool);
  assert.equal(c.produtoAtivoId, joyId);
  assert.equal(c.produtoOrigemId, joyId);
});

test('a conversa que já tem produto não é mexida quando o anúncio dela ganha o vínculo', async () => {
  const canal = await criarCanal(pool);
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-pix' } });
  const c = await conversaDoLead(pool);
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2, "produtoOrigemId" = $2 WHERE id = $1`, [
    c.id,
    canal.produtoId,
  ]);
  await sincronizarAnuncios(db, [PIX], relogio);
  const depois = await conversaDoLead(pool);
  assert.equal(depois.produtoAtivoId, canal.produtoId);
  assert.equal(depois.produtoOrigemId, canal.produtoId);
});

test('source_id que a Meta não devolve como anúncio fica como está, e o próximo referral busca de novo', async () => {
  // A Meta responde igual para o id que não é anúncio e para o token sem permissão de leitura:
  // fechar a linha aqui deixaria o anúncio sem vínculo para sempre.
  await criarCanal(pool);
  await receberTexto(db, relogio, 'vi a publicação', { referral: { sourceId: 'post-1' } });
  const { id: anuncioId } = (await pool.query(`SELECT id FROM "AnunciosMeta"`)).rows[0];
  await pool.query(`DELETE FROM graphile_worker._private_jobs`);
  relogio.avancar(5_000);
  const r = await gravarAnuncioBuscado(db, anuncioId, null, relogio);
  assert.deepEqual(r.semVinculo, { sourceId: 'post-1', campanha: null, nome: null });
  const [a] = await anuncios();
  assert.equal(a.produtoId, null);
  assert.equal(a.sincronizadoEm, null);
  assert.deepEqual(a.updatedAt, T0);

  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'oi de novo', { referral: { sourceId: 'post-1' } });
  assert.equal((await jobsDa(pool, 'buscarAnuncio')).length, 1);
});

test('a busca do anúncio entra na fila com a prioridade do lead, para chegar antes do turno', async () => {
  await criarCanal(pool);
  await receberTexto(db, relogio, 'vi o anúncio', { referral: { sourceId: 'ad-pix' } });
  const { rows } = await pool.query(
    `SELECT t.identifier, j.priority FROM graphile_worker._private_jobs j
       JOIN graphile_worker._private_tasks t ON t.id = j.task_id
      WHERE t.identifier IN ('buscarAnuncio', 'rodarTurno') ORDER BY t.identifier`,
  );
  assert.deepEqual(rows, [
    { identifier: 'buscarAnuncio', priority: 0 },
    { identifier: 'rodarTurno', priority: 0 },
  ]);
});

test('a mensagem pronta acompanha a Meta, e a leitura que vem sem ela não apaga a que já se conhece (A46)', async () => {
  const pronta = async () =>
    (await pool.query(`SELECT "mensagemPronta" FROM "AnunciosMeta" WHERE "sourceId" = 'ad-pix'`)).rows[0]
      .mensagemPronta;
  await sincronizarAnuncios(db, [{ ...PIX, mensagemPronta: 'Quero saber mais' }], relogio);
  assert.equal(await pronta(), 'Quero saber mais');
  await sincronizarAnuncios(db, [{ ...PIX, mensagemPronta: 'Qual o valor?' }], relogio);
  assert.equal(await pronta(), 'Qual o valor?');
  await sincronizarAnuncios(db, [PIX], relogio);
  assert.equal(await pronta(), 'Qual o valor?');
});
