import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ehPalavraChaveOptOut, ehConfirmacaoOptOut } from '../../../src/index.ts';

test('palavras-chave de opt-out, com normalização de acento, caixa, espaço e pontuação (B7)', () => {
  for (const texto of [
    'parar',
    'Parar',
    ' SAIR ',
    'pare!',
    'Pare.',
    'cancelar inscrição',
    'Cancelar Inscricao',
    'PÁRE',
  ]) {
    assert.equal(ehPalavraChaveOptOut(texto), true, texto);
  }
});

test('a palavra-chave dentro de uma frase não é opt-out', () => {
  for (const texto of [
    'quero sair do aluguel',
    'não vou parar de procurar',
    'pare de brincadeira kkk',
    'sairia caro?',
    '',
  ]) {
    assert.equal(ehPalavraChaveOptOut(texto), false, texto);
  }
});

test('confirmam o opt-out "sim" ou uma das palavras-chave', () => {
  for (const texto of ['sim', 'Sim!', 'SIM.', 'parar', 'sair']) assert.equal(ehConfirmacaoOptOut(texto), true, texto);
  for (const texto of ['não', 'sim, mas antes me fala do preço', 'simples', 'ok']) {
    assert.equal(ehConfirmacaoOptOut(texto), false, texto);
  }
});
