import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, novoPool } from '../banco.ts';
import { criarDb, relogioFixo, lerArquivoProduto, importarProduto, consultarProduto } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const arquivo = (nome: string) =>
  JSON.parse(readFileSync(new URL(`../../../catalogo/${nome}`, import.meta.url), 'utf8'));
let aurora: string;
let mirante: string;
let tbv: string;

before(async () => {
  await recriarBanco();
  aurora = (await importarProduto(db, lerArquivoProduto(arquivo('ficticio-jardim-aurora.json')), relogio)).produtoId;
  mirante = (await importarProduto(db, lerArquivoProduto(arquivo('ficticio-mirante-do-rio.json')), relogio)).produtoId;
  tbv = (await importarProduto(db, lerArquivoProduto(arquivo('torre-bela-vista.json')), relogio)).produtoId;
  // Um texto que cita o código interno de uma categoria.
  await pool.query(
    `INSERT INTO "NotasProduto" (id, "produtoId", tipo, tema, titulo, texto, exposicao, "updatedAt")
     VALUES (gen_random_uuid(), $1, 'fato', 'uso_unidade', 'vista', 'As unidades LIVRE de frente têm vista para o rio.', 'reativo', now())`,
    [mirante],
  );
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const consultar = (produtoId: string, tema?: string) => consultarProduto(db.cliente(), { produtoId, tema });

test('sem tema: o resumo traz só o que é proativo, e a lista de temas', async () => {
  const r = await consultar(aurora);
  assert.ok(r.ok && r.tipo === 'resumo');
  const texto = JSON.stringify(r);
  assert.match(texto, /previsão de entrega é dezembro de 2028/, 'fato proativo');
  assert.match(texto, /289\.000/, 'preço a partir de');
  assert.doesNotMatch(texto, /escola estadual/, 'fato reativo só pelo tema');
  assert.doesNotMatch(texto, /comissão/i, 'fato interno nunca');
  assert.doesNotMatch(texto, /HIS-1|MERC/, 'código de categoria nunca');
  assert.deepEqual(r.produto.categorias, [
    'unidades para renda familiar de até 3 salários mínimos',
    'unidades sem limite de renda',
  ]);
  assert.ok(!r.temas.includes('permuta'));
  assert.ok(r.temas.includes('localizacao') && r.temas.includes('custos') && r.temas.includes('composicao_renda'));
  assert.ok(!r.temas.includes('comercial'), 'tema só de fato interno não aparece');
});

test('com tema: traz os itens proativos e reativos do tema', async () => {
  const r = await consultar(aurora, 'localizacao');
  assert.ok(r.ok && r.tipo === 'tema');
  const textos = r.itens.map((i) => i.resposta);
  assert.ok(textos.some((t) => t?.includes('escola estadual')));
  assert.ok(textos.some((t) => t?.includes('Estação Aurora')));
});

test('o tema é comparado sem acento e sem caixa', async () => {
  const r = await consultar(aurora, 'Localização');
  assert.ok(r.ok && r.tipo === 'tema' && r.itens.length === 2);
});

test('item sem texto volta como sem resposta aprovada', async () => {
  const custos = await consultar(aurora, 'custos');
  assert.ok(custos.ok && custos.tipo === 'tema');
  assert.deepEqual(
    custos.itens.map((i) => [i.titulo, i.resposta, i.semResposta]),
    [['condominio', null, true]],
  );
  const temporada = await consultar(aurora, 'locacao_temporada');
  assert.ok(temporada.ok && temporada.tipo === 'tema');
  assert.equal(temporada.itens[0]!.semResposta, true, 'política sem resposta');
  const usos = await consultar(aurora, 'usos_permitidos');
  assert.ok(usos.ok && usos.tipo === 'tema');
  assert.equal(usos.itens[0]!.semResposta, undefined, 'política só com valores tem resposta');
  assert.deepEqual(usos.itens[0]!.detalhes, { valores: ['moradia', 'locacao_tradicional'] });
});

test('objeção traz a pergunta de antes e a resposta aprovada', async () => {
  const r = await consultar(aurora, 'preco');
  assert.ok(r.ok && r.tipo === 'tema');
  const objecao = r.itens.find((i) => i.tipo === 'objecao')!;
  assert.match(objecao.perguntaAntes!, /entrada ou o valor da parcela/);
  assert.match(objecao.resposta!, /entrada pode ser parcelada/);
});

test('tema inexistente, ou só interno, devolve os temas disponíveis', async () => {
  for (const tema of ['violencia', 'comercial']) {
    const r = await consultar(aurora, tema);
    assert.ok(!r.ok, tema);
    assert.equal(r.codigo, 'parametro_invalido');
    assert.match(r.orientacao, /localizacao/);
  }
});

test('código de categoria vira o rótulo do cliente, na política e no texto', async () => {
  const temporada = await consultar(mirante, 'locacao_temporada');
  assert.ok(temporada.ok && temporada.tipo === 'tema');
  assert.deepEqual(temporada.itens[0]!.detalhes, { permitida: true, categorias: ['todas as unidades'] });
  const uso = await consultar(mirante, 'uso_unidade');
  assert.ok(uso.ok && uso.tipo === 'tema');
  assert.ok(uso.itens.every((i) => !/\bLIVRE\b/.test(i.resposta ?? '')));
  assert.ok(uso.itens.some((i) => i.resposta?.includes('As unidades todas as unidades de frente')));
});

test('tema de preço: traz o "a partir de" e a tabela em linhas, com o rótulo da categoria (A29)', async () => {
  const r = await consultar(tbv, 'preco');
  assert.ok(r.ok && r.tipo === 'tema');
  assert.ok(r.itens.some((i) => i.titulo === 'preco_a_partir_de'));
  const tabela = r.itens.find((i) => i.titulo === 'tabela_precos');
  assert.ok(tabela, 'a tabela de preços vem no tema');
  assert.equal(tabela.tema, 'preco');
  assert.deepEqual(tabela.detalhes, {
    linhas: [
      {
        planta: 'Studio',
        categoria: 'unidades para renda familiar de até 6 salários mínimos',
        areaM2: '24',
        precoAPartirDe: 'R$\u00a0321.929,00',
      },
      {
        planta: 'Studio',
        categoria: 'unidades de mercado livre, sem limite de renda',
        areaM2: '24',
        precoAPartirDe: 'R$\u00a0400.852,00',
      },
      {
        planta: 'Studio',
        categoria: 'unidades para renda familiar de até 10 salários mínimos',
        areaM2: '30',
        precoAPartirDe: 'R$\u00a0458.321,00',
      },
      {
        planta: '1 dormitório',
        categoria: 'unidades para renda familiar de até 10 salários mínimos',
        areaM2: '43',
        precoAPartirDe: 'R$\u00a0571.992,00',
      },
      {
        planta: '2 dormitórios',
        categoria: 'unidades para renda familiar de até 10 salários mínimos',
        areaM2: '43',
        precoAPartirDe: 'R$\u00a0571.992,00',
      },
      {
        planta: '2 dormitórios',
        categoria: 'unidades de mercado livre, sem limite de renda',
        areaM2: '43',
        precoAPartirDe: 'R$\u00a0793.029,00',
        vagas: 1,
      },
      // Linha sem preço (A30): a unidade existe, e o preço fica para o atendente do produto.
      {
        planta: '2 dormitórios',
        categoria: 'unidades para renda familiar de até 10 salários mínimos',
        areaM2: '45',
        precoAPartirDe: 'a confirmar com o especialista do empreendimento',
      },
    ],
  });
  assert.doesNotMatch(JSON.stringify(r), /R2V|HMP|HIS-2/, 'código de categoria nunca');
});

test('a tabela de preços fica fora do resumo: só o preço "a partir de" vai em todo turno', async () => {
  const r = await consultar(tbv);
  assert.ok(r.ok && r.tipo === 'resumo');
  assert.ok(r.itens.some((i) => i.titulo === 'preco_a_partir_de'));
  assert.ok(!r.itens.some((i) => i.titulo === 'tabela_precos'));
  assert.doesNotMatch(JSON.stringify(r), /793\.029/);
});

test('no resumo, a área de cada planta vem das linhas da tabela de preços (A30)', async () => {
  const r = await consultar(tbv);
  assert.ok(r.ok && r.tipo === 'resumo');
  assert.deepEqual(
    r.produto.tipologias.map((t) => [t.nome, t.areasM2]),
    [
      ['2 dormitórios', ['43', '45']],
      ['Studio', ['24', '30']],
      ['1 dormitório', ['43']],
    ],
  );
  assert.ok(r.produto.tipologias.every((t) => !('areaM2' in t)));
  // Produto sem tabela de preços: a planta vai sem área.
  const semTabela = await consultar(mirante);
  assert.ok(semTabela.ok && semTabela.tipo === 'resumo');
  assert.ok(semTabela.produto.tipologias.every((t) => t.areasM2.length === 0));
});

test('produto sem tabela de preços devolve só o "a partir de" no tema de preço', async () => {
  const r = await consultar(mirante, 'preco');
  assert.ok(r.ok && r.tipo === 'tema');
  assert.deepEqual(
    r.itens.map((i) => i.titulo),
    ['preco_a_partir_de'],
  );
});

test('produto que não está ativo não é consultado (A24)', async () => {
  await pool.query(`UPDATE "Produtos" SET status = 'rascunho' WHERE id = $1`, [tbv]);
  const r = await consultar(tbv);
  assert.ok(!r.ok);
  assert.equal(r.codigo, 'parametro_invalido');
});
