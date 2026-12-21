import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarDb, relogioFixo, lerArquivoProduto, importarProduto, ErroProdutoIncompleto } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const TBV = JSON.parse(readFileSync(new URL('../../../catalogo/torre-bela-vista.json', import.meta.url), 'utf8'));

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function contagens() {
  const tabelas = [
    'Tenants',
    'Produtos',
    'Tipologias',
    'CategoriasUnidade',
    'PoliticasProduto',
    'NotasProduto',
    'JanelasVisita',
    'PerfisComprador',
    'AnunciosMeta',
  ];
  const r: Record<string, number> = {};
  for (const t of tabelas) r[t] = Number((await pool.query(`SELECT count(*) FROM "${t}"`)).rows[0].count);
  return r;
}

function comAnuncios() {
  const a = structuredClone(TBV);
  a.anuncios.lista = [
    { sourceId: 'ad-servidor-03', nome: 'servidor_c03', persona: 'servidor', gancho: 'a 5 minutos do Fórum' },
    { sourceId: 'ad-generico', nome: 'generico' },
  ];
  return a;
}

test('importa o produto com tudo o que o arquivo traz', async () => {
  const r = await importarProduto(db, lerArquivoProduto(comAnuncios()), relogio);
  assert.deepEqual(await contagens(), {
    Tenants: 1,
    Produtos: 1,
    Tipologias: 7,
    CategoriasUnidade: 3,
    PoliticasProduto: 4,
    NotasProduto: 12 + 10 + 3 + 1 + 1 + 1, // fatos, objeções, metrôs, lazer, preço, visita
    JanelasVisita: 7,
    PerfisComprador: 5,
    AnunciosMeta: 2,
  });
  const { rows: produto } = await pool.query(`SELECT * FROM "Produtos" WHERE id = $1`, [r.produtoId]);
  assert.equal(produto[0].codigo, 'torre_bela_vista');
  assert.equal(produto[0].status, 'ativo');
  assert.deepEqual(produto[0].criteriosQualificacao.obrigatorios, ['objetivo', 'formaPagamento']);

  const { rows: janela } = await pool.query(
    `SELECT "horaInicio"::text AS inicio, "horaFim"::text AS fim FROM "JanelasVisita" WHERE "diaSemana" = 0`,
  );
  assert.deepEqual(janela[0], { inicio: '08:00:00', fim: '20:00:00' });

  const { rows: anuncios } = await pool.query(
    `SELECT a."sourceId", a.gancho, p.codigo AS persona, a."produtoId"
     FROM "AnunciosMeta" a LEFT JOIN "PerfisComprador" p ON p.id = a."perfilCompradorId" ORDER BY a."sourceId"`,
  );
  assert.deepEqual(
    anuncios.map((a) => [a.sourceId, a.persona, a.produtoId]),
    [
      ['ad-generico', null, r.produtoId],
      ['ad-servidor-03', 'servidor', r.produtoId],
    ],
  );
  const { rows: padrao } = await pool.query(`SELECT codigo FROM "PerfisComprador" WHERE padrao`);
  assert.deepEqual(padrao, [{ codigo: 'padrao' }]);

  // Cada tipologia é uma planta numa área e numa categoria do mesmo produto (A29, A30).
  const { rows: tipologias } = await pool.query(
    `SELECT t.codigo, t."areaM2"::float AS area, c.codigo AS categoria, t."precoMin"::float AS preco, t.vagas
     FROM "Tipologias" t LEFT JOIN "CategoriasUnidade" c ON c.id = t."categoriaId" AND c."produtoId" = t."produtoId"
     ORDER BY t.dormitorios, t."areaM2", c.codigo`,
  );
  assert.deepEqual(
    tipologias.map((t) => [t.codigo, t.area, t.categoria, t.preco, t.vagas]),
    [
      ['studio_24_his2', 24, 'HIS-2', 321929, null],
      ['studio_24_r2v', 24, 'R2V', 400852, null],
      ['studio_30_hmp', 30, 'HMP', 458321, null],
      ['um_dormitorio_43_hmp', 43, 'HMP', 571992, null],
      ['dois_dormitorios_43_hmp', 43, 'HMP', 571992, null],
      ['dois_dormitorios_43_r2v', 43, 'R2V', 793029, 1],
      ['dois_dormitorios_45_hmp', 45, 'HMP', null, null],
    ],
  );
  const { rows: foco } = await pool.query(`SELECT "tipologiasFoco" FROM "PerfisComprador" WHERE codigo = 'servidor'`);
  assert.deepEqual(foco[0].tipologiasFoco, ['Studio', '2 dormitórios']);
});

test('rodar de novo não duplica nada e mantém os ids', async () => {
  const primeira = await importarProduto(db, lerArquivoProduto(comAnuncios()), relogio);
  const ids = async () =>
    (
      await pool.query(
        `SELECT (SELECT array_agg(id ORDER BY codigo) FROM "Tipologias") AS t,
                (SELECT array_agg(id ORDER BY codigo) FROM "PerfisComprador") AS p,
                (SELECT array_agg(id ORDER BY codigo) FROM "CategoriasUnidade") AS c`,
      )
    ).rows[0];
  const antes = { contagens: await contagens(), ids: await ids() };
  const segunda = await importarProduto(db, lerArquivoProduto(comAnuncios()), relogio);
  assert.equal(segunda.produtoId, primeira.produtoId);
  assert.deepEqual({ contagens: await contagens(), ids: await ids() }, antes);
});

test('o import atualiza o que mudou no arquivo', async () => {
  await importarProduto(db, lerArquivoProduto(comAnuncios()), relogio);
  const a = comAnuncios();
  a.produto.fatos[0].texto = 'Pronto para morar, com habite-se.';
  a.produto.categoriasUnidade[1].rotuloCliente = 'unidades para renda de até 10 salários mínimos';
  a.personas[0].tom = 'formal';
  a.anuncios.lista[0].persona = 'casal';
  a.produto.janelaVisitas.diasSemana = ['sab', 'dom'];
  await importarProduto(db, lerArquivoProduto(a), relogio);

  const um = async (sql: string) => (await pool.query(sql)).rows[0];
  assert.equal(
    (await um(`SELECT texto FROM "NotasProduto" WHERE titulo = 'pronto_para_morar'`)).texto,
    'Pronto para morar, com habite-se.',
  );
  assert.match(
    (await um(`SELECT "rotuloCliente" FROM "CategoriasUnidade" WHERE codigo = 'HMP'`)).rotuloCliente,
    /renda de até 10/,
  );
  assert.equal((await um(`SELECT tom FROM "PerfisComprador" WHERE codigo = 'servidor'`)).tom, 'formal');
  assert.equal(
    (
      await um(
        `SELECT p.codigo FROM "AnunciosMeta" a JOIN "PerfisComprador" p ON p.id = a."perfilCompradorId" WHERE a."sourceId" = 'ad-servidor-03'`,
      )
    ).codigo,
    'casal',
  );
  assert.equal(Number((await um(`SELECT count(*) FROM "JanelasVisita"`)).count), 2);
});

test('anúncio desconhecido, criado pela ENTRADA antes do import, ganha produto e persona', async () => {
  await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "updatedAt") VALUES (gen_random_uuid(), 'ad-servidor-03', now())`,
  );
  const r = await importarProduto(db, lerArquivoProduto(comAnuncios()), relogio);
  const { rows } = await pool.query(`SELECT "produtoId" FROM "AnunciosMeta" WHERE "sourceId" = 'ad-servidor-03'`);
  assert.equal(rows[0].produtoId, r.produtoId);
});

test('dois produtos da mesma incorporadora ficam no mesmo tenant', async () => {
  const outro = structuredClone(TBV);
  outro.produto.codigo = 'outro_produto';
  outro.produto.nome = 'Outro Produto';
  await importarProduto(db, lerArquivoProduto(TBV), relogio);
  await importarProduto(db, lerArquivoProduto(outro), relogio);
  const c = await contagens();
  assert.equal(c.Tenants, 1);
  assert.equal(c.Produtos, 2);
});

test('a indicação do arquivo é gravada no produto, e o arquivo sem o campo grava nenhum (A37)', async () => {
  const indicacaoDe = async (id: string) =>
    (await pool.query(`SELECT indicacao FROM "Produtos" WHERE id = $1`, [id])).rows[0].indicacao;
  const a = structuredClone(TBV);
  a.produto.indicacao = 'mesma_incorporadora';
  const { produtoId } = await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.equal(await indicacaoDe(produtoId), 'mesma_incorporadora');
  delete a.produto.indicacao;
  await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.equal(await indicacaoDe(produtoId), 'nenhum');
});

test('o modelo de atendimento do arquivo é gravado no produto, e sai quando some do arquivo', async () => {
  const modeloDe = async (id: string) =>
    (await pool.query(`SELECT "modeloAtendimento" FROM "Produtos" WHERE id = $1`, [id])).rows[0].modeloAtendimento;
  const a = structuredClone(TBV);
  const { produtoId } = await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.equal(await modeloDe(produtoId), null);
  a.produto.modeloAtendimento = 'mcmv';
  await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.equal(await modeloDe(produtoId), 'mcmv');
  delete a.produto.modeloAtendimento;
  await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.equal(await modeloDe(produtoId), null);
});

test('o código de anúncio do produto e da persona é gravado, e sai quando some do arquivo (A41)', async () => {
  const codigos = async () => ({
    produto: (await pool.query(`SELECT "codigoAnuncio" FROM "Produtos"`)).rows[0].codigoAnuncio,
    personas: (
      await pool.query(
        `SELECT codigo, "codigoAnuncio" FROM "PerfisComprador" WHERE "codigoAnuncio" IS NOT NULL ORDER BY codigo`,
      )
    ).rows,
  });
  const a = structuredClone(TBV);
  a.produto.codigoAnuncio = 'TORRE BELA VISTA';
  a.personas[0].codigoAnuncio = 'P1';
  await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.deepEqual(await codigos(), {
    produto: 'TORRE BELA VISTA',
    personas: [{ codigo: a.personas[0].id, codigoAnuncio: 'P1' }],
  });
  delete a.produto.codigoAnuncio;
  delete a.personas[0].codigoAnuncio;
  await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.deepEqual(await codigos(), { produto: null, personas: [] });
});

test('produto incompleto não é gravado como ativo, e nada do arquivo entra (A24)', async () => {
  const a = structuredClone(TBV);
  a.produto.status = 'ativo';
  a.produto.precoAPartirDe = { valor: null };
  await assert.rejects(importarProduto(db, lerArquivoProduto(a), relogio), (e: unknown) => {
    assert.ok(e instanceof ErroProdutoIncompleto);
    assert.deepEqual(e.faltando, ['preço "a partir de"']);
    return true;
  });
  assert.equal(Number((await pool.query(`SELECT count(*) FROM "Produtos"`)).rows[0].count), 0);

  a.produto.precoAPartirDe = { valor: 321929 };
  await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.equal((await pool.query(`SELECT status FROM "Produtos"`)).rows[0].status, 'ativo');
});

test('a pergunta do portão e as mensagens prontas vêm do arquivo, e a chave dele não muda no import (A46)', async () => {
  const a = structuredClone(TBV);
  a.produto.perguntaPortao = 'Você procura para morar ou para investir?';
  a.produto.mensagensProntas = ['Quero saber mais'];
  const { produtoId } = await importarProduto(db, lerArquivoProduto(a), relogio);
  const produto = async () =>
    (await pool.query(`SELECT portao, "perguntaPortao", "mensagensProntas" FROM "Produtos" WHERE id = $1`, [produtoId]))
      .rows[0];
  const lido = {
    perguntaPortao: 'Você procura para morar ou para investir?',
    mensagensProntas: ['Quero saber mais'],
  };
  assert.deepEqual(await produto(), { portao: false, ...lido });

  await pool.query(`UPDATE "Produtos" SET portao = true WHERE id = $1`, [produtoId]);
  await importarProduto(db, lerArquivoProduto(a), relogio);
  assert.deepEqual(await produto(), { portao: true, ...lido });

  // Tirar do arquivo a pergunta de um portão ligado é recusado, e o produto fica como estava.
  delete a.produto.perguntaPortao;
  await assert.rejects(importarProduto(db, lerArquivoProduto(a), relogio), /portao_com_pergunta/);
  assert.deepEqual(await produto(), { portao: true, ...lido });
});
