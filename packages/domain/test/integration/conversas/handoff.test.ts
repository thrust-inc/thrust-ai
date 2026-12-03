import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead, mensagensDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  transferirParaHumano,
  encerrarConversa,
  TEXTOS_FIXOS,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let canal: Awaited<ReturnType<typeof criarCanal>>;
let conversaId: string;
let leadId: string;
let turno: TurnoEmCurso;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'quero falar com uma pessoa');
  const c = await conversaDoLead(pool);
  conversaId = c.id;
  leadId = c.leadId;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const status = async () => (await conversaDoLead(pool)).status;
async function qualificar(st = 'qualificado') {
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`,
    [leadId, canal.produtoId, st],
  );
}

test('pedido de humano sem qualificação qualificado em nenhum produto é recusado com nao_qualificado', async () => {
  await qualificar('em_andamento');
  const r = await transferirParaHumano(db, turno, { motivo: 'pediu_humano' }, relogio);
  assert.equal(r.ok ? null : r.codigo, 'nao_qualificado');
  assert.equal(await status(), 'ativa');
  assert.equal((await pool.query(`SELECT 1 FROM "Notificacoes"`)).rowCount, 0);
});

test('lead qualificado que pede humano vai para com_humano, com o aviso e o Evento', async () => {
  await qualificar();
  const r = await transferirParaHumano(db, turno, { motivo: 'pediu_humano' }, relogio);
  assert.ok(r.ok);
  assert.equal(await status(), 'com_humano');
  const aviso = (await pool.query(`SELECT tipo, payload FROM "Notificacoes"`)).rows[0];
  assert.deepEqual(aviso, { tipo: 'handoff', payload: { motivo: 'pediu_humano' } });
  assert.ok((await pool.query(`SELECT 1 FROM "Eventos" WHERE tipo = 'handoff'`)).rowCount);
});

test('irritação ou reclamação passa sem qualificação', async () => {
  const r = await transferirParaHumano(db, turno, { motivo: 'reclamacao' }, relogio);
  assert.ok(r.ok);
  assert.equal(await status(), 'com_humano');
});

test('motivo desconhecido é parametro_invalido', async () => {
  const r = await transferirParaHumano(db, turno, { motivo: 'cansei' as never }, relogio);
  assert.equal(r.ok ? null : r.codigo, 'parametro_invalido');
});

test('encerrarConversa com opt_out envia a pergunta de confirmação e não encerra a conversa (B7)', async () => {
  const r = await encerrarConversa(db, turno, { motivo: 'opt_out' }, relogio);
  assert.ok(r.ok);
  const c = await conversaDoLead(pool);
  assert.equal(c.status, 'ativa');
  assert.equal(c.dataOptOut, null);
  assert.ok(c.dataPedidoOptOut);
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => [m.origem, m.texto]),
    [['sistema', TEXTOS_FIXOS.confirmacaoOptOut]],
  );
  // Chamar de novo, com o pedido pendente, não repete a pergunta.
  await encerrarConversa(db, turno, { motivo: 'opt_out' }, relogio);
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 1);
});

test('encerrarConversa sem motivo opt_out é parametro_invalido', async () => {
  const r = await encerrarConversa(db, turno, { motivo: 'outro' as never }, relogio);
  assert.equal(r.ok ? null : r.codigo, 'parametro_invalido');
});
