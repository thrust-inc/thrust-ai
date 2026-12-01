import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarApp } from '../../src/app.ts';

test('health responde 200 com o banco no ar', async () => {
  const res = await criarApp({ bancoOk: async () => true }).request('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, banco: true });
});

test('health responde 503 com o banco fora', async () => {
  const res = await criarApp({ bancoOk: async () => false }).request('/health');
  assert.equal(res.status, 503);
});
