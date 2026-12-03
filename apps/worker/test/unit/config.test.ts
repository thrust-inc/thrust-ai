import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerConfig } from '../../src/config.ts';

const BASE = { DATABASE_URL_DIRECT: 'postgres://x', OPENAI_API_KEY: 'sk-teste', OPENAI_MODEL: 'modelo-x' };

test('o worker não sobe sem OPENAI_API_KEY', () => {
  assert.throws(() => lerConfig({ ...BASE, OPENAI_API_KEY: undefined }), /OPENAI_API_KEY/);
  assert.throws(() => lerConfig({ ...BASE, OPENAI_API_KEY: '' }), /OPENAI_API_KEY/);
});

test('o worker não sobe sem OPENAI_MODEL', () => {
  assert.throws(() => lerConfig({ ...BASE, OPENAI_MODEL: undefined }), /OPENAI_MODEL/);
});

test('com a chave e o modelo, a configuração da OpenAI vem completa', () => {
  const config = lerConfig({ ...BASE, OPENAI_PRECO_ENTRADA: '2.5', OPENAI_PRECO_SAIDA: '10' });
  assert.deepEqual(config.openai, {
    apiKey: 'sk-teste',
    modelo: 'modelo-x',
    preco: { entradaPorMilhaoUsd: 2.5, saidaPorMilhaoUsd: 10 },
  });
});
