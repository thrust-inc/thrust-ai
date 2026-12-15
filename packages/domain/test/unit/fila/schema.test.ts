import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerSchemaFila, SCHEMA_FILA_PADRAO } from '../../../src/fila/schema.ts';

test('sem GRAPHILE_WORKER_SCHEMA, a fila fica no schema graphile_worker, como na produção', () => {
  assert.equal(SCHEMA_FILA_PADRAO, 'graphile_worker');
  assert.equal(lerSchemaFila({}), 'graphile_worker');
  assert.equal(lerSchemaFila({ GRAPHILE_WORKER_SCHEMA: '' }), 'graphile_worker');
});

test('o preview põe a fila no public, onde o banco de dev deixa criar', () => {
  assert.equal(lerSchemaFila({ GRAPHILE_WORKER_SCHEMA: 'public' }), 'public');
});

test('o schema entra no SQL como identificador: só letras minúsculas, números e sublinhado', () => {
  for (const ruim of ['Public', 'fila;drop table x', '"public"', '1fila', 'fila-x']) {
    assert.throws(() => lerSchemaFila({ GRAPHILE_WORKER_SCHEMA: ruim }), /GRAPHILE_WORKER_SCHEMA/, ruim);
  }
});
