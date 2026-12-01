import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase, inserirTurn, inserirMensagemSaida } from '../fixtures.ts';
import { criarDb, pegarTurnPendente, pegarMensagemPendente, relogioFixo } from '../../../src/index.ts';

// Dois "workers": cada um com o seu pool, como dois processos.
const workerA = criarDb(novoPool());
const workerB = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
let base: Awaited<ReturnType<typeof criarBase>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
});
after(async () => {
  await Promise.all([workerA.fechar(), workerB.fechar(), pool.end()]);
});

test('dois workers nunca pegam o mesmo Turn', async () => {
  for (let i = 0; i < 20; i++) {
    await pool.query(`DELETE FROM "Turns"`);
    const turnId = await inserirTurn(pool, base.conversaId, 'pendente');
    const [a, b] = await Promise.all([
      pegarTurnPendente(workerA, { conversaId: base.conversaId, workerId: 'A', relogio }),
      pegarTurnPendente(workerB, { conversaId: base.conversaId, workerId: 'B', relogio }),
    ]);
    const pegos = [a, b].filter((t) => t !== null);
    assert.equal(pegos.length, 1, `rodada ${i}: exatamente um worker pega o Turn`);
    assert.equal(pegos[0]!.id, turnId);
  }
});

test('o Turn pego fica rodando com lease de 90 s e startedAt', async () => {
  const turnId = await inserirTurn(pool, base.conversaId, 'pendente');
  const turn = await pegarTurnPendente(workerA, { conversaId: base.conversaId, workerId: 'A', relogio });
  assert.equal(turn?.id, turnId);
  const { rows } = await pool.query(`SELECT * FROM "Turns" WHERE id = $1`, [turnId]);
  assert.equal(rows[0].status, 'rodando');
  assert.equal(rows[0].lockedBy, 'A');
  assert.equal(rows[0].lockedUntil.getTime() - relogio.agora().getTime(), 90_000);
  assert.equal(rows[0].startedAt.getTime(), relogio.agora().getTime());
  assert.equal(rows[0].attempts, 1);
});

test('não pega Turn com runAt no futuro nem com outro rodando na conversa', async () => {
  await inserirTurn(pool, base.conversaId, 'pendente', new Date('2026-12-01T12:00:05Z'));
  assert.equal(await pegarTurnPendente(workerA, { conversaId: base.conversaId, workerId: 'A', relogio }), null);
  await pool.query(`UPDATE "Turns" SET "runAt" = $1`, [new Date(0)]);
  await inserirTurn(pool, base.conversaId, 'rodando');
  assert.equal(await pegarTurnPendente(workerA, { conversaId: base.conversaId, workerId: 'A', relogio }), null);
});

test('dois workers nunca pegam a mesma Mensagem e respeitam a ordem', async () => {
  for (let i = 0; i < 20; i++) {
    await pool.query(`DELETE FROM "Mensagens"`);
    const primeira = await inserirMensagemSaida(pool, base.conversaId, 'pendente', new Date('2026-12-01T11:00:00Z'));
    await inserirMensagemSaida(pool, base.conversaId, 'pendente', new Date('2026-12-01T11:00:01Z'));
    const [a, b] = await Promise.all([
      pegarMensagemPendente(workerA, { conversaId: base.conversaId, relogio }),
      pegarMensagemPendente(workerB, { conversaId: base.conversaId, relogio }),
    ]);
    const pegas = [a, b].filter((m) => m !== null);
    assert.equal(pegas.length, 1, `rodada ${i}: uma mensagem enviando por vez na conversa`);
    assert.equal(pegas[0]!.id, primeira, `rodada ${i}: a pendente mais antiga sai primeiro`);
  }
});

test('a Mensagem pega fica enviando com lease de 60 s, e falhou ou incerta não seguram a próxima', async () => {
  await inserirMensagemSaida(pool, base.conversaId, 'falhou', new Date('2026-12-01T10:00:00Z'));
  await inserirMensagemSaida(pool, base.conversaId, 'incerta', new Date('2026-12-01T10:00:01Z'));
  const pendente = await inserirMensagemSaida(pool, base.conversaId, 'pendente', new Date('2026-12-01T10:00:02Z'));
  const msg = await pegarMensagemPendente(workerA, { conversaId: base.conversaId, relogio });
  assert.equal(msg?.id, pendente);
  const { rows } = await pool.query(`SELECT status, "lockedUntil" FROM "Mensagens" WHERE id = $1`, [pendente]);
  assert.equal(rows[0].status, 'enviando');
  assert.equal(rows[0].lockedUntil.getTime() - relogio.agora().getTime(), 60_000);
  assert.equal(await pegarMensagemPendente(workerB, { conversaId: base.conversaId, relogio }), null);
});
