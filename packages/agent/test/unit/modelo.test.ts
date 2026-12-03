import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeloRoteirizado } from '../../src/index.ts';

test('o modelo falso segue o roteiro, guarda os pedidos e termina quando o roteiro acaba', async () => {
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'oi' } }]]);
  const pedido = { instrucoes: 'x', entrada: [], tools: [] };
  const r1 = await modelo.gerar(pedido, {});
  assert.deepEqual(r1.chamadas, [{ callId: 'call_1', nome: 'responder', argumentos: '{"texto":"oi"}' }]);
  const r2 = await modelo.gerar(pedido, {});
  assert.deepEqual(r2.chamadas, []);
  assert.equal(modelo.pedidos.length, 2);
});
