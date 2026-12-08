import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarDb, garantirNumero, relogioFixo } from '../../../src/index.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const relogio = relogioFixo(new Date('2026-12-08T12:00:00Z'));
const numeros = async () => (await pool.query(`SELECT "wabaId", "phoneNumberId" FROM "WaAccounts"`)).rows;

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(async () => {
  await pool.end();
  await db.fechar();
});

test('o número do agente é cadastrado uma vez, e a subida seguinte do worker não duplica', async () => {
  await garantirNumero(db, { wabaId: 'waba-1', phoneNumberId: 'phone-9' }, relogio);
  await garantirNumero(db, { wabaId: 'waba-1', phoneNumberId: 'phone-9' }, relogio);
  assert.deepEqual(await numeros(), [{ wabaId: 'waba-1', phoneNumberId: 'phone-9' }]);
});

test('o número que mudou de WABA tem a WABA corrigida', async () => {
  await garantirNumero(db, { wabaId: 'waba-1', phoneNumberId: 'phone-9' }, relogio);
  await garantirNumero(db, { wabaId: 'waba-2', phoneNumberId: 'phone-9' }, relogio);
  assert.deepEqual(await numeros(), [{ wabaId: 'waba-2', phoneNumberId: 'phone-9' }]);
});
