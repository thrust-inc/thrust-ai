import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerConvencao, normalizarCodigoAnuncio, resolverVinculo } from '../../../src/index.ts';

// Os nomes das campanhas do Joy Lapa, como estão na conta de anúncios.
const JOY_LAPA = [
  ['JOY LAPA | P1 Casal | Leads Site | Dez26 — Cópia', 'P1 Casal | V01 Boleto e a Chave | 25-33 | SP Capital'],
  ['JOY LAPA | P1 Casal | Leads Site | Dez26 — Cópia', 'P1 Casal | V02 PIX de 500 reais | 25-33 | SP Capital'],
  ['JOY LAPA | P1 Casal | Leads Site | Dez26 — Cópia', 'P1 Casal | V03 Quanto você acha | 25-33 | SP Capital'],
  ['JOY LAPA | P2 Jovem | Leads Site | Dez26 — Cópia', 'P2 Jovem | V01 Mãe Desconfiada | 23-30 | SP Capital'],
  ['JOY LAPA | P2 Jovem | Leads Site | Dez26 — Cópia', 'P2 Jovem | V02 Gente olha o que eu achei | 23-30 | SP Capital'],
  ['JOY LAPA | P2 Jovem | Leads Site | Dez26 — Cópia', 'P2 Jovem | V03 Fatura do Delivery | 23-30 | SP Capital'],
  ['JOY LAPA | P3 Trem | Leads Site | Dez26 — Cópia', 'P3 Trem | V01 Cronometrei até a estação | 27-40 | SP Capital'],
  [
    'JOY LAPA | P3 Trem | Leads Site | Dez26 — Cópia',
    'P3 Trem | V02 3 mentiras sobre comprar um apê | 27-40 | SP Capital',
  ],
] as const;

const anuncioDe = (conjunto: string) => conjunto.split(' | ').slice(0, 2).join(' | ');

test('os nomes do Joy Lapa dão o produto, a persona e o criativo', () => {
  const lidos = JOY_LAPA.map(([campanha, conjunto]) =>
    lerConvencao({ campanha, conjunto, anuncio: anuncioDe(conjunto) }),
  );
  assert.deepEqual(lidos, [
    { produto: 'JOY LAPA', persona: 'P1', criativo: 'V01 Boleto e a Chave' },
    { produto: 'JOY LAPA', persona: 'P1', criativo: 'V02 PIX de 500 reais' },
    { produto: 'JOY LAPA', persona: 'P1', criativo: 'V03 Quanto você acha' },
    { produto: 'JOY LAPA', persona: 'P2', criativo: 'V01 Mãe Desconfiada' },
    { produto: 'JOY LAPA', persona: 'P2', criativo: 'V02 Gente olha o que eu achei' },
    { produto: 'JOY LAPA', persona: 'P2', criativo: 'V03 Fatura do Delivery' },
    { produto: 'JOY LAPA', persona: 'P3', criativo: 'V01 Cronometrei até a estação' },
    { produto: 'JOY LAPA', persona: 'P3', criativo: 'V02 3 mentiras sobre comprar um apê' },
  ]);
});

test('o sufixo de cópia é ignorado em qualquer nível, e o código não depende de caixa, acento ou espaços', () => {
  assert.deepEqual(
    lerConvencao({
      campanha: '  joy  lapa — Cópia | P1 Casal | Leads Site | Dez26',
      conjunto: null,
      anuncio: 'p1 Casal | V02 PIX de 500 reais - Copy 2',
    }),
    { produto: 'JOY LAPA', persona: 'P1', criativo: 'V02 PIX de 500 reais' },
  );
  assert.equal(normalizarCodigoAnuncio(' Jardim  São  José '), 'JARDIM SAO JOSE');
});

test('o anúncio fora do formato usa a persona e o criativo do nome do conjunto', () => {
  assert.deepEqual(
    lerConvencao({
      campanha: 'JOY LAPA | P3 Trem | Leads Site | Dez26',
      conjunto: 'P3 Trem | V01 Cronometrei até a estação | 27-40 | SP Capital',
      anuncio: 'Novo anúncio de Leads',
    }),
    { produto: 'JOY LAPA', persona: 'P3', criativo: 'V01 Cronometrei até a estação' },
  );
});

test('nome fora do formato não dá produto nem persona, sem erro', () => {
  const vazio = { produto: null, persona: null, criativo: null };
  assert.deepEqual(
    lerConvencao({ campanha: 'Campanha de teste', conjunto: 'Conjunto 1', anuncio: 'Anúncio 1' }),
    vazio,
  );
  assert.deepEqual(lerConvencao({ campanha: null, conjunto: null, anuncio: null }), vazio);
  assert.deepEqual(lerConvencao({ campanha: ' | | ', conjunto: '|', anuncio: '|' }), vazio);
  // Sem a campanha não há produto, mas a persona e o criativo do anúncio são lidos.
  assert.deepEqual(lerConvencao({ campanha: null, conjunto: null, anuncio: 'P1 Casal | V01 Boleto e a Chave' }), {
    produto: null,
    persona: 'P1',
    criativo: 'V01 Boleto e a Chave',
  });
});

const CATALOGO = [
  {
    produtoId: 'joy',
    codigoAnuncio: 'Joy Lapa',
    personas: [
      { id: 'joy-casal', codigoAnuncio: 'P1' },
      { id: 'joy-jovem', codigoAnuncio: 'p2' },
    ],
  },
  { produtoId: 'torre', codigoAnuncio: 'TORRE BELA VISTA', personas: [{ id: 'torre-servidor', codigoAnuncio: 'P7' }] },
];

test('o vínculo casa o produto e a persona pelo código de anúncio do catálogo', () => {
  assert.deepEqual(resolverVinculo({ produto: 'JOY LAPA', persona: 'P1', criativo: 'x' }, CATALOGO), {
    produtoId: 'joy',
    perfilCompradorId: 'joy-casal',
  });
  assert.deepEqual(resolverVinculo({ produto: 'JOY LAPA', persona: 'P2', criativo: 'x' }, CATALOGO), {
    produtoId: 'joy',
    perfilCompradorId: 'joy-jovem',
  });
});

test('código de produto que não existe deixa o anúncio sem vínculo', () => {
  const semVinculo = { produtoId: null, perfilCompradorId: null };
  assert.deepEqual(resolverVinculo({ produto: 'OUTRO PRODUTO', persona: 'P1', criativo: 'x' }, CATALOGO), semVinculo);
  assert.deepEqual(resolverVinculo({ produto: null, persona: 'P1', criativo: 'x' }, CATALOGO), semVinculo);
});

test('código de persona que não existe, ou que é de outro produto, vincula só o produto', () => {
  const soProduto = { produtoId: 'joy', perfilCompradorId: null };
  assert.deepEqual(resolverVinculo({ produto: 'JOY LAPA', persona: 'P9', criativo: 'x' }, CATALOGO), soProduto);
  assert.deepEqual(resolverVinculo({ produto: 'JOY LAPA', persona: 'P7', criativo: 'x' }, CATALOGO), soProduto);
  assert.deepEqual(resolverVinculo({ produto: 'JOY LAPA', persona: null, criativo: null }, CATALOGO), soProduto);
});
