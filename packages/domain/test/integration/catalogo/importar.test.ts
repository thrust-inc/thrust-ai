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
    'PrecosUnidade',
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
    Tipologias: 3,
    CategoriasUnidade: 3,
    PoliticasProduto: 4,
    NotasProduto: 12 + 10 + 3 + 1 + 1 + 1, // fatos, objeções, metrôs, lazer, preço, visita
    PrecosUnidade: 7,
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

  // Tabela de preços (A29): cada linha aponta para a planta e a categoria do mesmo produto.
  const { rows: precos } = await pool.query(
    `SELECT t.codigo AS planta, c.codigo AS categoria, l."areaM2"::float AS area, l."precoMin"::float AS preco, l.vagas
     FROM "PrecosUnidade" l
     JOIN "Tipologias" t ON t.id = l."tipologiaId" AND t."produtoId" = l."produtoId"
     JOIN "CategoriasUnidade" c ON c.id = l."categoriaId" AND c."produtoId" = l."produtoId"
     ORDER BY l."precoMin" NULLS LAST, t.codigo`,
  );
  assert.deepEqual(
    precos.map((l) => [l.planta, l.categoria, l.area, l.preco, l.vagas]),
    [
      ['studio', 'HIS-2', 24, 321929, null],
      ['studio', 'R2V', 24, 400852, null],
      ['studio', 'HMP', 30, 458321, null],
      ['dois_dormitorios', 'HMP', 43, 571992, null],
      ['um_dormitorio', 'HMP', 43, 571992, null],
      ['dois_dormitorios', 'R2V', 43, 793029, 1],
      ['dois_dormitorios', 'HMP', 45, null, null],
    ],
  );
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
  a.produto.tabelaPrecos = [{ tipologia: 'studio', categoria: 'HIS-2', areaM2: 24, precoMin: 330000 }];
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
  assert.deepEqual(
    (await pool.query(`SELECT "precoMin"::float AS preco FROM "PrecosUnidade"`)).rows,
    [{ preco: 330000 }],
    'a tabela de preços é trocada inteira',
  );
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
