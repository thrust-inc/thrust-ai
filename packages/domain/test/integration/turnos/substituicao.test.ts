import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, jobsDa, apagarJobs, conversaDoLead, turnsDa, mensagensDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  responder,
  finalizarTurno,
  ErroTurnoSubstituido,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** Avança até o runAt do Turn pendente e o pega. */
async function pegar(): Promise<TurnoEmCurso> {
  const pendente = (await turnsDa(pool, conversaId)).find((t) => t.status === 'pendente');
  relogio.avancar(Math.max(0, pendente.runAt.getTime() - relogio.agora().getTime()));
  const turno = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(turno);
  return { turnId: turno.id, workerId: 'A' };
}

test('responder grava a mensagem pendente e o job enviarMensagem na mesma transação', async () => {
  const turno = await pegar();
  const r = await responder(db, turno, { texto: 'Oi! Tudo bem?' }, relogio);
  assert.ok(r.ok);
  const [m] = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(m.id, r.mensagemId);
  assert.equal(m.origem, 'agente');
  assert.equal(m.status, 'pendente');
  assert.equal(m.turnId, turno.turnId);
  assert.equal(m.texto, 'Oi! Tudo bem?');
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: m.id }],
  );
});

test('responder recusa texto vazio com parametro_invalido', async () => {
  const turno = await pegar();
  const r = await responder(db, turno, { texto: '   ' }, relogio);
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.codigo, 'parametro_invalido');
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
});

test('mensagem que chega no meio do turno descarta a resposta e deixa o turno substituido', async () => {
  const turno = await pegar();
  relogio.avancar(3000);
  await receberTexto(db, relogio, 'ah, e tem vaga de garagem?');
  await apagarJobs(pool);

  await assert.rejects(responder(db, turno, { texto: 'resposta velha' }, relogio), ErroTurnoSubstituido);
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
  const turns = await turnsDa(pool, conversaId);
  assert.deepEqual(
    turns.map((t) => t.status),
    ['substituido', 'pendente'],
  );
  const jobs = await jobsDa(pool, 'rodarTurno');
  assert.equal(jobs.length, 1, 'o Turn pendente ganha o seu job');
  assert.equal(jobs[0]!.run_at.getTime(), turns[1].runAt.getTime());
});

test('na 3ª vez seguida, a resposta sai mesmo com mensagem nova', async () => {
  for (let vez = 1; vez <= 3; vez++) {
    const turno = await pegar();
    relogio.avancar(2000);
    await receberTexto(db, relogio, `mais uma ${vez}`);
    const resposta = responder(db, turno, { texto: `resposta ${vez}` }, relogio);
    if (vez < 3) await assert.rejects(resposta, ErroTurnoSubstituido);
    else assert.ok((await resposta).ok, 'depois de dois descartes seguidos, a resposta é enviada');
  }
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => m.texto),
    ['resposta 3'],
  );
});

test('o descarte seguido é contado por conversa e zera com um turno que responde', async () => {
  // 2 descartes, 1 turno normal, e de novo: o próximo descarte volta a valer.
  for (let vez = 1; vez <= 2; vez++) {
    const turno = await pegar();
    relogio.avancar(2000);
    await receberTexto(db, relogio, `mais uma ${vez}`);
    await assert.rejects(responder(db, turno, { texto: 'x' }, relogio), ErroTurnoSubstituido);
  }
  const normal = await pegar();
  assert.ok((await responder(db, normal, { texto: 'respondi' }, relogio)).ok);
  assert.equal(await finalizarTurno(db, normal, { status: 'ok' }, relogio), true);

  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'outra pergunta');
  const turno = await pegar();
  relogio.avancar(2000);
  await receberTexto(db, relogio, 'e mais outra');
  await assert.rejects(responder(db, turno, { texto: 'y' }, relogio), ErroTurnoSubstituido);
});

test('ao terminar, o turno enfileira o Turn pendente da conversa', async () => {
  const turno = await pegar();
  relogio.avancar(3000);
  await receberTexto(db, relogio, 'chegou durante o turno');
  await apagarJobs(pool);
  assert.equal(await finalizarTurno(db, turno, { status: 'ok' }, relogio), true);
  const turns = await turnsDa(pool, conversaId);
  assert.deepEqual(
    turns.map((t) => t.status),
    ['ok', 'pendente'],
  );
  const jobs = await jobsDa(pool, 'rodarTurno');
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0]!.run_at.getTime(), turns[1].runAt.getTime());
});
