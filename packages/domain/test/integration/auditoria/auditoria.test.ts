import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import * as auditoria from '../../../src/auditoria/index.ts';
import { criarDb, CTX_SISTEMA, relogioFixo } from '../../../src/index.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(async () => {
  await pool.end();
  await db.fechar();
});

test('o módulo de auditoria só expõe a inserção', () => {
  assert.deepEqual(Object.keys(auditoria).sort(), ['registrarEvento']);
});

test('registrarEvento insere em Eventos com o horário do relógio', async () => {
  await db.cliente(CTX_SISTEMA).$transaction((tx) =>
    auditoria.registrarEvento(
      tx,
      {
        tipo: 'conversa.encerrada',
        entidade: 'Conversas',
        entidadeId: 'c1',
        ator: 'sistema',
        dados: { antes: 'ativa', depois: 'encerrada' },
      },
      relogio,
    ),
  );
  const { rows } = await pool.query(`SELECT * FROM "Eventos"`);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tipo, 'conversa.encerrada');
  assert.equal(rows[0].createdAt.getTime(), relogio.agora().getTime());
});

test('Eventos recusa UPDATE, DELETE e TRUNCATE', async () => {
  await db
    .cliente(CTX_SISTEMA)
    .$transaction((tx) =>
      auditoria.registrarEvento(tx, { tipo: 't', entidade: 'Leads', entidadeId: 'l1', ator: 'agente' }, relogio),
    );
  await assert.rejects(pool.query(`UPDATE "Eventos" SET tipo = 'x'`), /só recebe inserções/);
  await assert.rejects(pool.query(`DELETE FROM "Eventos"`), /só recebe inserções/);
  await assert.rejects(pool.query(`TRUNCATE "Eventos"`), /só recebe inserções/);
});
