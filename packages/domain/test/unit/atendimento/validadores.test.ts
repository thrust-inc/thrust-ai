import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarTextoDoModelo, type ValidadoresDeSaida } from '../../../src/index.ts';

const V: ValidadoresDeSaida = { maximoEmojis: 1, palavrasProibidas: ['aprovado', 'marcado'] };
const recusa = (texto: string, v = V) => validarTextoDoModelo(v, texto);

test('texto dentro das regras passa', () => {
  assert.equal(recusa('Oi, Marina! Que bom te ver por aqui 😊'), null);
  assert.equal(recusa('Quem aprova é o banco, depois da análise.'), null);
  assert.equal(recusa('Vamos marcar a sua visita?'), null);
});

test('mais emojis que o limite é recusado; emoji composto conta como um', () => {
  const r = recusa('Ótima notícia 🎉 vamos lá 😊');
  assert.equal(r?.codigo, 'fora_do_modelo');
  assert.match(r!.orientacao, /no máximo 1 emoji/);
  assert.equal(recusa('Vocês dois 👨‍👩‍👧 são bem-vindos'), null);
  assert.equal(recusa('Combinado 👍🏽'), null);
  assert.equal(recusa('Visita amanhã às 10h, no número 381'), null, 'dígito não é emoji');
});

test('palavra proibida é recusada inteira, sem olhar acento, caixa, gênero ou plural', () => {
  for (const texto of [
    'Você está aprovado!',
    'Sua visita está MARCADA.',
    'Vocês foram aprovados',
    'Ficou marcado para sábado',
    'Você foi pré-aprovado no formulário',
  ]) {
    const r = recusa(texto);
    assert.equal(r?.codigo, 'fora_do_modelo', texto);
  }
  assert.match(recusa('Você está aprovado!')!.orientacao, /"aprovado"/);
});

test('palavra parecida não é recusada', () => {
  assert.equal(recusa('A aprovação é do banco, e a marcação do horário é com o especialista.'), null);
  assert.equal(recusa('Depois de aprovar o cadastro, o banco chama para o contrato.'), null);
  assert.equal(recusa('O Supermercado fica perto.'), null);
});

test('sem validadores na definição, nada é conferido', () => {
  assert.equal(recusa('Aprovado 🎉🎉🎉', { maximoEmojis: null, palavrasProibidas: [] }), null);
});
