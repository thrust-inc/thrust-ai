import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead, turnsDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  somarUsoTurno,
  finalizarTurno,
  devolverTurno,
  executarManutencao,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const USO = { tokens: 1200, custo: 0.0045, modelo: 'modelo-falso', promptVersion: 'v1' };
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function pegar(workerId: string): Promise<TurnoEmCurso> {
  const turno = await pegarTurnPendente(db, { conversaId, workerId, relogio });
  assert.ok(turno);
  return { turnId: turno.id, workerId };
}

test('o gasto de cada ida ao modelo é somado ao Turn', async () => {
  const a = await pegar('A');
  await somarUsoTurno(db, a.turnId, USO);
  await somarUsoTurno(db, a.turnId, { ...USO, tokens: 300, custo: 0.001 });
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.tokens, 1500);
  assert.equal(Number(turn.cost), 0.0055);
  assert.equal(turn.modelo, 'modelo-falso');
  assert.equal(turn.promptVersion, 'v1');
});

test('o fim do turno não apaga o gasto, nem quando termina falhou pelo prazo', async () => {
  const a = await pegar('A');
  await somarUsoTurno(db, a.turnId, USO);
  assert.equal(await finalizarTurno(db, a, { status: 'falhou', lastError: 'prazo do turno' }, relogio), true);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'falhou');
  assert.equal(turn.tokens, 1200);
  assert.equal(Number(turn.cost), 0.0045);
});

test('o Turn que volta para a fila soma o gasto de todas as tentativas', async () => {
  const a = await pegar('A');
  await somarUsoTurno(db, a.turnId, USO);
  await devolverTurno(db, a, relogio); // deploy
  const b = await pegar('B');
  await somarUsoTurno(db, b.turnId, USO);
  relogio.avancar(91_000);
  await executarManutencao(db, relogio); // lease vencida
  const c = await pegar('C');
  await somarUsoTurno(db, a.turnId, USO); // o worker B, atrasado, ainda soma o que gastou
  await somarUsoTurno(db, c.turnId, USO);
  await finalizarTurno(db, c, { status: 'ok' }, relogio);

  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'ok');
  assert.equal(turn.tokens, 4 * 1200);
  assert.equal(Number(turn.cost), 4 * 0.0045);
});

test('somar o gasto não mexe em updatedAt, que ordena os turnos terminados', async () => {
  const a = await pegar('A');
  await finalizarTurno(db, a, { status: 'ok' }, relogio);
  const antes = (await turnsDa(pool, conversaId))[0].updatedAt;
  relogio.avancar(10_000);
  await somarUsoTurno(db, a.turnId, USO);
  assert.deepEqual((await turnsDa(pool, conversaId))[0].updatedAt, antes);
});
