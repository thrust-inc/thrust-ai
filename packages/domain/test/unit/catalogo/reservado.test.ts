import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acharTermoReservado, type AssuntoReservado } from '../../../src/index.ts';

const CATEGORIAS: AssuntoReservado = {
  assunto: 'categorias de unidade',
  saber: 'Há unidades com limite de renda familiar e unidades sem limite.',
  dizer: 'Diga que o atendente do produto mostra quais unidades servem.',
  termos: ['mercado livre', 'faixas de renda', 'HIS', 'habitação de interesse social'],
};
const achar = (texto: string) => acharTermoReservado([CATEGORIAS], texto)?.termo ?? null;

test('acha o termo sem diferenciar maiúsculas, acentos e espaços', () => {
  assert.equal(achar('Essa planta é do Mercado  Livre.'), 'mercado livre');
  assert.equal(achar('É uma unidade de habitacao de interesse social'), 'habitação de interesse social');
  assert.equal(achar('unidade HIS-2, no 5º andar'), 'HIS');
  assert.equal(acharTermoReservado([CATEGORIAS], 'unidade his')?.assunto, CATEGORIAS);
});

test('só vale a palavra inteira, e o termo como foi declarado', () => {
  assert.equal(achar('O prédio tem história no Centro.'), null, 'HIS não é pedaço de palavra');
  assert.equal(achar('Pode me dizer sua faixa de renda?'), null, 'perguntar a renda não é o assunto reservado');
  assert.equal(achar('Temos studios e 2 dormitórios.'), null);
});

test('sem assunto reservado, nada é achado', () => {
  assert.equal(acharTermoReservado([], 'mercado livre'), null);
});
