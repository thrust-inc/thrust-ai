// Limite de taxa das rotas públicas do convite: janela fixa por chave, contada no banco.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarDb, consumirLimite, relogioFixo } from '../../../src/index.ts';

const pool = novoPool();
const db = criarDb(novoPool(10));
const LIMITE = { chave: 'convite:aceitar:203.0.113.20', janelaSeg: 900, max: 3 };

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(async () => {
  await pool.end();
  await db.fechar();
});

const novoRelogio = () => relogioFixo(new Date('2026-12-01T12:00:00Z'));

test('aceita até o máximo e recusa a seguinte, dizendo quanto falta para a janela reabrir', async () => {
  const relogio = novoRelogio();
  for (let i = 1; i <= 3; i++)
    assert.deepEqual(await consumirLimite(db, LIMITE, relogio), { ok: true }, `chamada ${i}`);

  relogio.avancar(60_000);

  assert.deepEqual(await consumirLimite(db, LIMITE, relogio), { ok: false, esperaSeg: 840 });
});

test('a janela reabre depois do prazo, contado da primeira chamada', async () => {
  const relogio = novoRelogio();
  for (let i = 1; i <= 4; i++) await consumirLimite(db, LIMITE, relogio);
  relogio.avancar(899_000);
  assert.equal((await consumirLimite(db, LIMITE, relogio)).ok, false);

  relogio.avancar(1_000);

  assert.deepEqual(await consumirLimite(db, LIMITE, relogio), { ok: true });
});

test('cada chave tem a sua contagem', async () => {
  const relogio = novoRelogio();
  for (let i = 1; i <= 4; i++) await consumirLimite(db, LIMITE, relogio);

  assert.deepEqual(await consumirLimite(db, { ...LIMITE, chave: 'convite:aceitar:203.0.113.21' }, relogio), {
    ok: true,
  });
});

test('20 chamadas ao mesmo tempo não passam do máximo', async () => {
  const relogio = novoRelogio();

  const respostas = await Promise.all(Array.from({ length: 20 }, () => consumirLimite(db, LIMITE, relogio)));

  assert.equal(respostas.filter((r) => r.ok).length, 3);
});
