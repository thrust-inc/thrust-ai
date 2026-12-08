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

test('campo a mais no objeto (a configuração traz o token) não vai para o banco nem quebra o cadastro', async () => {
  // O worker passa a configuração inteira da Meta. O erro de validação do Prisma imprime os argumentos.
  const config = { token: 'segredo', wabaId: 'waba-1', phoneNumberId: 'phone-7' };
  await garantirNumero(db, config, relogio);
  const { rows } = await pool.query(`SELECT "wabaId" FROM "WaAccounts" WHERE "phoneNumberId" = 'phone-7'`);
  assert.deepEqual(rows, [{ wabaId: 'waba-1' }]);
});
