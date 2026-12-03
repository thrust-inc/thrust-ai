import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, jobsDa, apagarJobs, conversaDoLead, turnsDa, mensagensDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  responder,
  renovarLease,
  finalizarTurno,
  devolverTurno,
  executarManutencao,
  ErroTurnoPerdido,
  type TurnoEmCurso,
} from '../../../src/index.ts';

// Dois "workers", cada um com o seu pool, como dois processos.
const workerA = criarDb(novoPool());
const workerB = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(workerA, relogio, 'oi, quero saber do apartamento');
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000); // debounce vencido
});
after(async () => {
  await Promise.all([workerA.fechar(), workerB.fechar(), pool.end()]);
});

async function pegar(db: typeof workerA, workerId: string): Promise<TurnoEmCurso> {
  const turno = await pegarTurnPendente(db, { conversaId, workerId, relogio });
  assert.ok(turno, `${workerId} pega o Turn`);
  return { turnId: turno.id, workerId };
}

test('o worker que perdeu a lease não grava nada', async () => {
  const a = await pegar(workerA, 'A');
  relogio.avancar(91_000);
  await executarManutencao(workerB, relogio);
  const b = await pegar(workerB, 'B');
  assert.equal(b.turnId, a.turnId, 'o mesmo Turn volta para a fila');

  await assert.rejects(responder(workerA, a, { texto: 'resposta atrasada' }, relogio), ErroTurnoPerdido);
  assert.equal(await finalizarTurno(workerA, a, { status: 'ok' }, relogio), false);
  assert.equal(await renovarLease(workerA, a, relogio), false);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'rodando');
  assert.equal(turn.lockedBy, 'B');
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);

  const r = await responder(workerB, b, { texto: 'oi! que bom que escreveu' }, relogio);
  assert.equal(r.ok, true);
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 1);
});

test('Turn com lease vencida volta para pendente até 2 vezes e depois termina falhou', async () => {
  const status: string[] = [];
  for (let i = 0; i < 3; i++) {
    await apagarJobs(pool);
    await pegar(workerA, 'A');
    relogio.avancar(91_000);
    await executarManutencao(workerA, relogio);
    const [turn] = await turnsDa(pool, conversaId);
    status.push(turn.status);
    if (turn.status === 'pendente') {
      const jobs = await jobsDa(pool, 'rodarTurno');
      assert.equal(jobs.length, 1, 'o Turn devolvido ganha um job rodarTurno');
      assert.deepEqual(jobs[0]!.payload, { conversaId });
    }
  }
  assert.deepEqual(status, ['pendente', 'pendente', 'falhou']);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.attempts, 3);
  assert.ok(turn.lastError, 'o motivo da falha fica em lastError');
});

test('Turn com lease vencida que já gravou resposta termina falhou e mantém a resposta', async () => {
  const a = await pegar(workerA, 'A');
  await responder(workerA, a, { texto: 'já respondi' }, relogio);
  relogio.avancar(91_000);
  await executarManutencao(workerA, relogio);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'falhou', 'rodar de novo duplicaria a resposta');
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(saida.length, 1);
  assert.equal(saida[0].status, 'pendente', 'a resposta gravada continua na fila de saída');
});

test('a lease renovada segura o Turn na manutenção', async () => {
  const a = await pegar(workerA, 'A');
  relogio.avancar(50_000);
  assert.equal(await renovarLease(workerA, a, relogio), true);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.lockedUntil.getTime(), relogio.agora().getTime() + 90_000);
  relogio.avancar(45_000); // 95 s depois de pegar, mas 45 s depois de renovar
  await executarManutencao(workerB, relogio);
  assert.equal((await turnsDa(pool, conversaId))[0].status, 'rodando');
});

test('o prazo total de 60 s vale mesmo com a lease renovada (A4)', async () => {
  const a = await pegar(workerA, 'A');
  relogio.avancar(40_000);
  assert.equal(await renovarLease(workerA, a, relogio), true);
  relogio.avancar(21_000); // 61 s depois de startedAt
  await assert.rejects(responder(workerA, a, { texto: 'tarde demais' }, relogio), ErroTurnoPerdido);
  assert.equal(await renovarLease(workerA, a, relogio), false);
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
});

test('o abortSignal devolve o Turn para pendente, com um job novo', async () => {
  const a = await pegar(workerA, 'A');
  await apagarJobs(pool);
  await devolverTurno(workerA, a, relogio);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'pendente');
  assert.equal(turn.lockedBy, null);
  assert.equal(turn.lockedUntil, null);
  assert.equal((await jobsDa(pool, 'rodarTurno')).length, 1);
});

test('Turn devolvido ou recuperado com outro pendente na conversa termina substituido', async () => {
  // O pendente vai responder tudo com o histórico completo, e só cabe um pendente por conversa.
  const a = await pegar(workerA, 'A');
  relogio.avancar(3000);
  await receberTexto(workerA, relogio, 'e o preço?');
  await devolverTurno(workerA, a, relogio);
  assert.deepEqual(
    (await turnsDa(pool, conversaId)).map((t) => t.status),
    ['substituido', 'pendente'],
  );

  relogio.avancar(10_000);
  await pegar(workerA, 'A');
  relogio.avancar(3000);
  await receberTexto(workerA, relogio, 'e o condomínio?');
  relogio.avancar(91_000);
  await executarManutencao(workerB, relogio);
  assert.deepEqual(
    (await turnsDa(pool, conversaId)).map((t) => t.status),
    ['substituido', 'substituido', 'pendente'],
  );
});
