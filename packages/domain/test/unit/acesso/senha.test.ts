import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarSenha, ErroSenhaInvalida, TAMANHO_MINIMO_SENHA } from '../../../src/acesso/index.ts';

test('senha com menos de 12 caracteres é recusada', () => {
  assert.equal(TAMANHO_MINIMO_SENHA, 12);
  assert.throws(() => validarSenha('a'.repeat(11)), ErroSenhaInvalida);
  assert.throws(() => validarSenha(''), ErroSenhaInvalida);
});

test('senha de 12 a 128 caracteres é aceita', () => {
  validarSenha('a'.repeat(12));
  validarSenha('a'.repeat(128));
});

test('senha acima do limite do login é recusada, para não gravar uma senha que nunca entra', () => {
  assert.throws(() => validarSenha('a'.repeat(129)), ErroSenhaInvalida);
});
