import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usoDaResposta } from '../../src/openai.ts';

test('o uso da OpenAI vira entrada, saída, cache lido e cache gravado, com o cache contido na entrada', () => {
  const usage = {
    input_tokens: 1000,
    input_tokens_details: { cached_tokens: 800, cache_write_tokens: 150 },
    output_tokens: 200,
    output_tokens_details: { reasoning_tokens: 50 },
    total_tokens: 1200,
  };
  assert.deepEqual(usoDaResposta(usage), {
    tokensEntrada: 1000,
    tokensSaida: 200,
    tokensCacheLido: 800,
    tokensCacheGravado: 150,
  });
});

test('sem usage na resposta, o uso é zero', () => {
  assert.deepEqual(usoDaResposta(undefined), {
    tokensEntrada: 0,
    tokensSaida: 0,
    tokensCacheLido: 0,
    tokensCacheGravado: 0,
  });
});
