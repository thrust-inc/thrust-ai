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

const CATALOGO = [
  {
    produtoId: 'joy',
    codigoAnuncio: 'Joy Lapa',
    personas: [
      { id: 'joy-casal', codigoAnuncio: 'P1' },
      { id: 'joy-jovem', codigoAnuncio: 'p2' },
      { id: 'joy-trem', codigoAnuncio: 'P3' },
    ],
  },
  { produtoId: 'torre', codigoAnuncio: 'TORRE BELA VISTA', personas: [{ id: 'torre-servidor', codigoAnuncio: 'P7' }] },
];

const vincular = (campanha: string | null, conjunto: string | null, anuncio: string | null) =>
  resolverVinculo(lerConvencao({ campanha, conjunto, anuncio }), CATALOGO);

test('os nomes do Joy Lapa dão o produto, a persona e o criativo', () => {
  const ids = JOY_LAPA.map(([campanha, conjunto]) => {
    const v = vincular(campanha, conjunto, anuncioDe(conjunto));
    return [v.produtoId, v.perfilCompradorId, v.criativo];
  });
  assert.deepEqual(ids, [
    ['joy', 'joy-casal', 'V01 Boleto e a Chave'],
    ['joy', 'joy-casal', 'V02 PIX de 500 reais'],
    ['joy', 'joy-casal', 'V03 Quanto você acha'],
    ['joy', 'joy-jovem', 'V01 Mãe Desconfiada'],
    ['joy', 'joy-jovem', 'V02 Gente olha o que eu achei'],
    ['joy', 'joy-jovem', 'V03 Fatura do Delivery'],
    ['joy', 'joy-trem', 'V01 Cronometrei até a estação'],
    ['joy', 'joy-trem', 'V02 3 mentiras sobre comprar um apê'],
  ]);
});

test('o prefixo de data na campanha não impede o produto (campanha real de 11/12/26)', () => {
  assert.deepEqual(
    vincular(
      '[11/12/26] JOY LAPA | P3 Trem | Leads Site | Dez26 | WPP',
      'P3 Trem | V01 Cronometrei até a estação | 27-40 | SP Capital',
      'P3 Trem | V01 Cronometrei até a estação',
    ),
    { produtoId: 'joy', perfilCompradorId: 'joy-trem', criativo: 'V01 Cronometrei até a estação' },
  );
});

test('o produto é achado em qualquer ponto da campanha, e a persona em qualquer segmento', () => {
  const esperado = { produtoId: 'joy', perfilCompradorId: 'joy-jovem', criativo: 'V02 Gente olha' };
  assert.deepEqual(
    vincular('Leads Site - joy  lapa - Dez26', null, '25-33 | P2 Jovem | V02 Gente olha | SP'),
    esperado,
  );
});

test('o código do produto é palavra inteira, e o mais longo vence', () => {
  assert.equal(vincular('ENJOY LAPA | P1 Casal | x', null, null).produtoId, null);
  const catalogo = [{ produtoId: 'curto', codigoAnuncio: 'JOY', personas: [] }, ...CATALOGO];
  const lido = lerConvencao({ campanha: 'JOY LAPA | P1', conjunto: null, anuncio: null });
  assert.equal(resolverVinculo(lido, catalogo).produtoId, 'joy');
  // Dois produtos com códigos do mesmo tamanho no nome: sem como saber qual é, fica sem vínculo.
  const igual = [...catalogo, { produtoId: 'rio', codigoAnuncio: 'RIO LAPA', personas: [] }];
  const lidoDois = lerConvencao({ campanha: 'JOY LAPA | RIO LAPA', conjunto: null, anuncio: null });
  assert.equal(resolverVinculo(lidoDois, igual).produtoId, null);
});

test('o sufixo de cópia é ignorado em qualquer nível, e o código não depende de caixa, acento ou espaços', () => {
  assert.deepEqual(
    vincular('  joy  lapa — Cópia | P1 Casal | Leads Site | Dez26', null, 'p1 Casal | V02 PIX de 500 reais - Copy 2'),
    {
      produtoId: 'joy',
      perfilCompradorId: 'joy-casal',
      criativo: 'V02 PIX de 500 reais',
    },
  );
  assert.equal(normalizarCodigoAnuncio(' Jardim  São  José '), 'JARDIM SAO JOSE');
});

test('o anúncio fora do formato usa a persona e o criativo do nome do conjunto', () => {
  assert.deepEqual(
    vincular(
      'JOY LAPA | P3 Trem | Leads Site | Dez26',
      'P3 Trem | V01 Cronometrei até a estação | 27-40 | SP Capital',
      'Novo anúncio de Leads',
    ),
    { produtoId: 'joy', perfilCompradorId: 'joy-trem', criativo: 'V01 Cronometrei até a estação' },
  );
});

test('nome fora do formato não dá produto nem persona, sem erro', () => {
  const vazio = { produtoId: null, perfilCompradorId: null, criativo: null };
  assert.deepEqual(vincular('Campanha de teste', 'Conjunto 1', 'Anúncio 1'), vazio);
  assert.deepEqual(vincular(null, null, null), vazio);
  assert.deepEqual(vincular(' | | ', '|', '|'), vazio);
  // Sem a campanha não há produto, mas o criativo do anúncio é lido.
  assert.deepEqual(vincular(null, null, 'P1 Casal | V01 Boleto e a Chave'), {
    ...vazio,
    criativo: 'V01 Boleto e a Chave',
  });
});

test('código de produto que não existe deixa o anúncio sem vínculo', () => {
  assert.equal(vincular('OUTRO PRODUTO | P1 Casal', null, null).produtoId, null);
});

test('código de persona que não existe, ou que é de outro produto, vincula só o produto', () => {
  assert.equal(vincular('JOY LAPA | P9 Outra', null, 'P9 Outra | V01 x').perfilCompradorId, null);
  assert.deepEqual(vincular('JOY LAPA', null, 'P7 Servidor | V01 x'), {
    produtoId: 'joy',
    perfilCompradorId: null,
    criativo: 'V01 x',
  });
});
