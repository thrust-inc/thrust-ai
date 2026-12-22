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
  consultarProduto,
} from '../../../src/index.ts';

// Exposição com_renda: o item do catálogo que fala das categorias de unidade só chega ao agente
// depois que o lead informou a renda. No Torre Bela Vista, é o caso da locação por temporada, que
// só vale nas unidades de mercado livre.
const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
let tbv: string;
let leadId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  const carga = lerArquivoProduto(
    JSON.parse(readFileSync(new URL('../../../catalogo/torre-bela-vista.json', import.meta.url), 'utf8')),
  );
  tbv = (await importarProduto(db, carga, relogio)).produtoId;
  leadId = (
    await pool.query(
      `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511', now()) RETURNING id`,
    )
  ).rows[0].id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const cliente = () => db.cliente(CTX_AGENTE);
/** Os dados do lead vão direto para a tabela: a consulta só lê o que está gravado. */
const lead = (dados: { finalidade?: string; formaPagamento?: string; renda?: number; rendaRecusada?: boolean }) =>
  pool.query(
    `INSERT INTO "DadosLead" (id, "leadId", finalidade, "formaPagamento", renda, "rendaRecusada", regioes, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2::"Finalidade", $3::"FormaPagamento", $4, $5, '{}', now())`,
    [leadId, dados.finalidade ?? null, dados.formaPagamento ?? null, dados.renda ?? null, dados.rendaRecusada ?? false],
  );
const tema = (nome: string, comLead = true) =>
  consultarProduto(cliente(), { produtoId: tbv, tema: nome, ...(comLead ? { leadId } : {}) });
const CATEGORIAS = /mercado livre|faixas? de renda|salários mínimos|limite de renda/i;

test('o resumo não traz item com_renda nem fala das categorias, mas lista o tema', async () => {
  const r = await consultarProduto(cliente(), { produtoId: tbv });
  assert.ok(r.ok && r.tipo === 'resumo');
  assert.ok(!r.itens.some((i) => i.tema === 'locacao_temporada'));
  assert.doesNotMatch(JSON.stringify([r.produto, r.itens]), CATEGORIAS);
  assert.ok(r.temas.includes('locacao_temporada'));
});

test('o resumo traz os assuntos reservados para o agente saber, sem os termos vetados', async () => {
  const r = await consultarProduto(cliente(), { produtoId: tbv });
  assert.ok(r.ok && r.tipo === 'resumo');
  assert.equal(r.reservado.length, 1);
  assert.deepEqual(Object.keys(r.reservado[0]!).sort(), ['assunto', 'dizer', 'saber']);
  assert.match(r.reservado[0]!.saber, /renda/i);
});

test('sem a renda do lead, o item com_renda não sai e a consulta diz que falta a renda', async () => {
  for (const comLead of [true, false]) {
    const r = await tema('locacao_temporada', comLead);
    assert.ok(r.ok && r.tipo === 'tema');
    assert.deepEqual(r.itens, []);
    assert.deepEqual(r.falta, ['renda']);
    assert.match(r.orientacao ?? '', /precisa de mais/i);
    assert.doesNotMatch(JSON.stringify(r), CATEGORIAS);
  }
});

test('outras informações do lead não liberam o item: só a renda', async () => {
  await lead({ finalidade: 'investir', formaPagamento: 'a_vista' });
  const r = await tema('locacao_temporada');
  assert.ok(r.ok && r.tipo === 'tema');
  assert.deepEqual(r.itens, []);
  assert.deepEqual(r.falta, ['renda']);
});

test('com a renda informada, o item sai inteiro', async () => {
  await lead({ renda: 20000 });
  const r = await tema('locacao_temporada');
  assert.ok(r.ok && r.tipo === 'tema');
  assert.match(r.itens[0]!.resposta ?? '', /temporada/i);
  assert.doesNotMatch(JSON.stringify(r), CATEGORIAS, 'nem o texto nem o detalhe da política nomeiam as categorias');
  assert.equal(r.falta, undefined);
});

test('renda recusada: o item não sai, e a orientação é não insistir', async () => {
  await lead({ rendaRecusada: true });
  const r = await tema('locacao_temporada');
  assert.ok(r.ok && r.tipo === 'tema');
  assert.deepEqual(r.itens, []);
  assert.equal(r.rendaRecusada, true);
  assert.match(r.orientacao ?? '', /não insista/i);
});

test('tema com item comum e item com_renda: o comum sai, o outro espera a renda', async () => {
  await pool.query(
    `INSERT INTO "NotasProduto" (id, "produtoId", tipo, tema, titulo, texto, exposicao, "updatedAt")
     VALUES (gen_random_uuid(), $1, 'fato', 'usos_permitidos', 'uso', 'O prédio é residencial.', 'reativo', now()),
            (gen_random_uuid(), $1, 'fato', 'usos_permitidos', 'temporada', 'Há unidades que aceitam temporada.', 'com_renda', now())`,
    [tbv],
  );
  const antes = await tema('usos_permitidos');
  assert.ok(antes.ok && antes.tipo === 'tema');
  assert.ok(antes.itens.length > 0);
  assert.doesNotMatch(JSON.stringify(antes.itens), CATEGORIAS);
  assert.deepEqual(antes.falta, ['renda']);
  await lead({ renda: 8000 });
  const depois = await tema('usos_permitidos');
  assert.ok(depois.ok && depois.tipo === 'tema');
  assert.ok(depois.itens.length > antes.itens.length);
});
