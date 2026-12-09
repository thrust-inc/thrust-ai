import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, novoPool } from '../banco.ts';
import { criarDb, relogioFixo, lerArquivoProduto, importarProduto, consultarProduto } from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const arquivo = (nome: string) => JSON.parse(readFileSync(urlDoProduto(nome), 'utf8'));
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
  assert.ok(!('categorias' in r.produto), 'o resumo não lista as categorias de unidade');
  assert.doesNotMatch(JSON.stringify(r.produto), /salários mínimos|limite de renda/, 'nem os tetos de renda');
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

test('o resumo mostra as plantas, com as áreas, sem preço, categoria nem vaga (A29, A30)', async () => {
  const r = await consultar(tbv);
  assert.ok(r.ok && r.tipo === 'resumo');
  assert.deepEqual(
    r.produto.tipologias.map((t) => [t.nome, t.dormitorios, t.areasM2]),
    [
      ['Studio', 0, ['24', '30']],
      ['1 dormitório', 1, ['43']],
      ['2 dormitórios', 2, ['43', '45']],
    ],
  );
  const plantas = JSON.stringify(r.produto.tipologias);
  assert.doesNotMatch(plantas, /571|793|400\.852|458/, 'o preço da planta não vai no resumo');
  assert.doesNotMatch(plantas, /vaga|salários|mercado livre|studio_24|R2V|HMP|HIS-2/i);
  // A descrição é da planta, uma vez só, mesmo repetida nas tipologias dela.
  const dois = r.produto.tipologias.find((t) => t.nome === '2 dormitórios')!;
  assert.equal(dois.descricao, 'A versão com um dos quartos removido e a sala ampliada é o 1 dormitório.');
});

test('produto que não está ativo não é consultado (A24)', async () => {
  await pool.query(`UPDATE "Produtos" SET status = 'rascunho' WHERE id = $1`, [tbv]);
  const r = await consultar(tbv);
  assert.ok(!r.ok);
  assert.equal(r.codigo, 'parametro_invalido');
});

test('o resumo traz o endereço da visita quando o produto tem um local próprio, e null quando não tem', async () => {
  const antes = await consultar(aurora);
  assert.ok(antes.ok && antes.tipo === 'resumo');
  assert.equal(antes.produto.enderecoVisita, null);
  await pool.query(`UPDATE "Produtos" SET "enderecoVisita" = $2 WHERE id = $1`, [
    aurora,
    'Av. das Palmeiras, 50, Centro',
  ]);
  const depois = await consultar(aurora);
  assert.ok(depois.ok && depois.tipo === 'resumo');
  assert.equal(depois.produto.enderecoVisita, 'Av. das Palmeiras, 50, Centro');
  await pool.query(`UPDATE "Produtos" SET "enderecoVisita" = NULL WHERE id = $1`, [aurora]);
});
