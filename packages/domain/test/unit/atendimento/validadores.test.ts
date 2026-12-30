import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarTextoDoModelo, type ValidadoresDeSaida } from '../../../src/index.ts';

const V: ValidadoresDeSaida = { palavrasProibidas: ['aprovado', 'marcado'] };
const recusa = (texto: string, v = V) => validarTextoDoModelo(v, texto);

test('texto dentro das regras passa', () => {
  assert.equal(recusa('Oi, Marina! Que bom te ver por aqui 😊'), null);
  assert.equal(recusa('Quem aprova é o banco, depois da análise.'), null);
  assert.equal(recusa('Vamos marcar a sua visita?'), null);
});

test('não há limite de emoji: a mensagem com vários passa', () => {
  assert.equal(recusa('Ótima notícia 🎉 vamos lá 😊'), null);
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
  assert.equal(recusa('Aprovado 🎉🎉🎉', { palavrasProibidas: [] }), null);
});
