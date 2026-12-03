import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enquadrar, type CategoriaParaEnquadrar } from '../../../src/index.ts';

// As três categorias do Torre Bela Vista.
const TBV: CategoriaParaEnquadrar[] = [
  { codigo: 'R2V', tetoRendaSm: null, usosPermitidos: ['moradia', 'locacao_tradicional', 'locacao_temporada'] },
  { codigo: 'HMP', tetoRendaSm: 10, usosPermitidos: ['moradia', 'locacao_tradicional'] },
  { codigo: 'HIS-2', tetoRendaSm: 6, usosPermitidos: ['moradia', 'locacao_tradicional'] },
];
const faixa = (deSm: number, ateSm: number | null) => ({ deSm, ateSm });

test('faixa de renda e uso dão as categorias elegíveis (A21)', () => {
  const casos: [string, Parameters<typeof enquadrar>[0], string[]][] = [
    ['até 6 SM, moradia: as três', { faixa: faixa(0, 6), uso: 'moradia' }, ['R2V', 'HMP', 'HIS-2']],
    ['de 6 a 10 SM, moradia: sem a HIS-2', { faixa: faixa(6, 10), uso: 'moradia' }, ['R2V', 'HMP']],
    ['acima de 10 SM: só o mercado livre', { faixa: faixa(10, null), uso: 'moradia' }, ['R2V']],
    ['até 6 SM, temporada: só o mercado livre', { faixa: faixa(0, 6), uso: 'locacao_temporada' }, ['R2V']],
    ['de 6 a 10 SM, aluguel tradicional', { faixa: faixa(6, 10), uso: 'locacao_tradicional' }, ['R2V', 'HMP']],
    ['sem uso informado, só a renda conta', { faixa: faixa(6, 10), uso: null }, ['R2V', 'HMP']],
  ];
  for (const [nome, lead, esperado] of casos) {
    const r = enquadrar(lead, TBV);
    assert.deepEqual(r.categoriasElegiveis, esperado, nome);
    assert.equal(r.aConfirmar, false, nome);
  }
});

test('"prefiro não informar" dá enquadramento a_confirmar, com as categorias que o uso permite', () => {
  const r = enquadrar({ faixa: 'recusada', uso: 'locacao_temporada' }, TBV);
  assert.deepEqual(r, { categoriasElegiveis: ['R2V'], aConfirmar: true });
  assert.deepEqual(enquadrar({ faixa: 'recusada', uso: 'moradia' }, TBV), {
    categoriasElegiveis: ['R2V', 'HMP', 'HIS-2'],
    aConfirmar: true,
  });
});

test('renda ainda não informada também fica a confirmar', () => {
  assert.deepEqual(enquadrar({ faixa: null, uso: null }, TBV), {
    categoriasElegiveis: ['R2V', 'HMP', 'HIS-2'],
    aConfirmar: true,
  });
});

test('renda acima de todos os tetos, num produto só de interesse social, não tem categoria', () => {
  const social = TBV.filter((c) => c.tetoRendaSm !== null);
  assert.deepEqual(enquadrar({ faixa: faixa(10, null), uso: 'moradia' }, social), {
    categoriasElegiveis: [],
    aConfirmar: false,
  });
});

test('uso que nenhuma categoria permite não tem categoria, mesmo com a renda recusada', () => {
  const semTemporada = TBV.slice(1);
  assert.deepEqual(enquadrar({ faixa: 'recusada', uso: 'locacao_temporada' }, semTemporada).categoriasElegiveis, []);
});

test('o limite da faixa no teto conta como dentro: "até 6" cabe na HIS-2, "de 6 a 10" não', () => {
  const his = [TBV[2]!];
  assert.deepEqual(enquadrar({ faixa: faixa(0, 6), uso: null }, his).categoriasElegiveis, ['HIS-2']);
  assert.deepEqual(enquadrar({ faixa: faixa(6, 10), uso: null }, his).categoriasElegiveis, []);
});
