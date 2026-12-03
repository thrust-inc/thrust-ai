import { test } from 'node:test';
import assert from 'node:assert/strict';
import { custoUsd, modeloRoteirizado } from '../../src/index.ts';

test('o custo soma entrada e saída pelo preço por milhão, em 6 casas', () => {
  const preco = { entradaPorMilhaoUsd: 2.5, saidaPorMilhaoUsd: 10 };
  assert.equal(custoUsd({ tokensEntrada: 2000, tokensSaida: 400 }, preco), 0.009);
  assert.equal(custoUsd({ tokensEntrada: 1, tokensSaida: 0 }, preco), 0.000003);
  assert.equal(custoUsd({ tokensEntrada: 0, tokensSaida: 0 }, preco), 0);
});

test('o modelo falso segue o roteiro, guarda os pedidos e termina quando o roteiro acaba', async () => {
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'oi' } }]]);
  const pedido = { instrucoes: 'x', entrada: [], tools: [] };
  const r1 = await modelo.gerar(pedido, {});
  assert.deepEqual(r1.chamadas, [{ callId: 'call_1', nome: 'responder', argumentos: '{"texto":"oi"}' }]);
  const r2 = await modelo.gerar(pedido, {});
  assert.deepEqual(r2.chamadas, []);
  assert.equal(modelo.pedidos.length, 2);
});
