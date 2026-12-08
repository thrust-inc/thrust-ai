// Fallback de turno falho: o lead que escreveu e ficou sem resposta recebe o aviso fixo.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, jobsDa, apagarJobs, conversaDoLead, mensagensDa, turnsDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  responder,
  finalizarTurno,
  executarManutencao,
  TEXTOS_FIXOS,
  MARCADOR_TURNO_FALHO,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let turno: TurnoEmCurso;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
  await apagarJobs(pool);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const falhar = () => finalizarTurno(db, turno, { status: 'falhou', lastError: 'erro do modelo' }, relogio);
const saidas = async () =>
  (await mensagensDa(pool, conversaId, 'saida')).map((m) => [m.origem, m.texto, m.status, m.interna]);
const jobsDeEnvio = async () => (await jobsDa(pool, 'enviarMensagem')).length;

test('turno de mensagem do lead que falha sem responder envia o fallback', async () => {
  assert.equal(await falhar(), true);
  assert.deepEqual(await saidas(), [['fallback', TEXTOS_FIXOS.turnoFalho, 'pendente', false]]);
  assert.equal(await jobsDeEnvio(), 1);
  const [turn] = await turnsDa(pool, conversaId);
  assert.deepEqual([turn.status, turn.lastError], ['falhou', 'erro do modelo']);
});

test('turno que falha depois de responder não envia o fallback', async () => {
  const r = await responder(db, turno, { texto: 'Olá!' }, relogio);
  assert.ok(r.ok);
  await apagarJobs(pool);
  await falhar();
  assert.deepEqual(await saidas(), [['agente', 'Olá!', 'pendente', false]]);
  assert.equal(await jobsDeEnvio(), 0);
});

for (const trigger of ['nudge', 'confirmacao', 'lembrete', 'verificacao']) {
  test(`turno de ${trigger} que falha deixa só o marcador interno`, async () => {
    await pool.query(`UPDATE "Turns" SET trigger = $2::"TriggerTurn" WHERE id = $1`, [turno.turnId, trigger]);
    await falhar();
    assert.deepEqual(await saidas(), [['fallback', MARCADOR_TURNO_FALHO, null, true]]);
    assert.equal(await jobsDeEnvio(), 0);
  });
}

test('com a janela fechada, o turno do lead que falha deixa só o marcador interno', async () => {
  await pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
    conversaId,
    new Date(relogio.agora().getTime() - 25 * 3600_000),
  ]);
  await falhar();
  assert.deepEqual(await saidas(), [['fallback', MARCADOR_TURNO_FALHO, null, true]]);
  assert.equal(await jobsDeEnvio(), 0);
});

test('turno que termina ok não gera fallback', async () => {
  await finalizarTurno(db, turno, { status: 'ok' }, relogio);
  assert.deepEqual(await saidas(), []);
});

test('a manutenção envia o fallback quando a lease vence com as tentativas esgotadas', async () => {
  await pool.query(`UPDATE "Turns" SET attempts = 3 WHERE id = $1`, [turno.turnId]);
  relogio.avancar(91_000);
  await executarManutencao(db, relogio);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'falhou');
  assert.deepEqual(await saidas(), [['fallback', TEXTOS_FIXOS.turnoFalho, 'pendente', false]]);
  assert.equal(await jobsDeEnvio(), 1);
});

test('a manutenção não envia o fallback quando a lease vence depois de a resposta ser gravada', async () => {
  const r = await responder(db, turno, { texto: 'Olá!' }, relogio);
  assert.ok(r.ok);
  relogio.avancar(91_000);
  await executarManutencao(db, relogio);
  assert.equal((await saidas()).filter(([origem]) => origem === 'fallback').length, 0);
});
