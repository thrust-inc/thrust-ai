// A47: a conversa vira real no responder, na qualificação ou na visita agendada, e é nesse momento
// que o LeadSubmitted e o ViewContent da atribuição saem.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { conversaDoLead, criarCanal, receberTexto } from '../conversa.ts';
import {
  criarDb,
  CTX_AGENTE,
  marcarConversaReal,
  pegarTurnPendente,
  registrarEventoMeta,
  relogioFixo,
  responder,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const ANUNCIO = { referral: { sourceId: 'ad-1', ctwaClid: 'clid-1' } };

/** O lead escreve e o turno dele começa. O anterior, se houver, termina. */
async function turnoDoLead(texto: string, extra = {}): Promise<TurnoEmCurso> {
  await pool.query(`UPDATE "Turns" SET status = 'ok', "lockedUntil" = NULL WHERE status = 'rodando'`);
  await receberTexto(db, relogio, texto, extra);
  relogio.avancar(10_000);
  const { id: conversaId } = await conversaDoLead(pool);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'w', relogio });
  assert.ok(pego);
  return { turnId: pego.id, workerId: 'w' };
}

const marcar = async (momento?: 'qualificacao' | 'visita_agendada') => {
  const { id } = await conversaDoLead(pool);
  await db.cliente(CTX_AGENTE).$transaction(async (tx) => {
    await marcarConversaReal(tx, id, relogio);
    if (momento) await registrarEventoMeta(tx, id, momento, relogio);
  });
};
const eventos = async () =>
  (await pool.query(`SELECT "eventName" FROM "EventosMeta" ORDER BY "createdAt", id`)).rows.map((e) => e.eventName);
const estado = async () => {
  const c = await conversaDoLead(pool);
  return [c.conversaReal, c.dataConversaReal] as [boolean, Date | null];
};

test('o responder com a marca grava a data e os dois eventos, uma vez só', async () => {
  let turno = await turnoDoLead('oi', ANUNCIO);
  assert.ok((await responder(db, turno, { texto: 'Como posso te chamar?', conversaReal: false }, relogio)).ok);
  assert.deepEqual(await estado(), [false, null]);
  assert.deepEqual(await eventos(), []);

  turno = await turnoDoLead('moro de aluguel');
  const quando = relogio.agora();
  assert.ok((await responder(db, turno, { texto: 'Legal!', conversaReal: true }, relogio)).ok);
  assert.deepEqual(await estado(), [true, quando]);
  assert.deepEqual(await eventos(), ['LeadSubmitted', 'ViewContent']);

  // A marca volta a falso e fica verdadeira de novo: a data é a da primeira vez, sem outro evento.
  turno = await turnoDoLead('kkk');
  assert.ok((await responder(db, turno, { texto: 'Certo.', conversaReal: false }, relogio)).ok);
  assert.deepEqual(await estado(), [false, quando]);
  turno = await turnoDoLead('quero comprar');
  assert.ok((await responder(db, turno, { texto: 'Vamos lá.', conversaReal: true }, relogio)).ok);
  assert.deepEqual(await estado(), [true, quando]);
  assert.equal((await eventos()).length, 2);
});

test('a conversa antiga, com o evento da primeira mensagem, não grava outro quando vira real', async () => {
  await turnoDoLead('oi', ANUNCIO);
  const { id } = await conversaDoLead(pool);
  await db.cliente(CTX_AGENTE).$transaction((tx) => registrarEventoMeta(tx, id, 'conversa_real', relogio));
  assert.equal((await eventos()).length, 2);
  await marcar();
  assert.equal((await eventos()).length, 2);
});

test('sem anúncio, a conversa ganha a data e nenhum evento', async () => {
  const turno = await turnoDoLead('quanto custa o studio?');
  assert.ok((await responder(db, turno, { texto: 'Oi!', conversaReal: true }, relogio)).ok);
  assert.deepEqual(await estado(), [true, relogio.agora()]);
  assert.deepEqual(await eventos(), []);
});

test('o false do responder não apaga a marca gravada no mesmo turno, mesmo quando a data é antiga', async () => {
  let turno = await turnoDoLead('moro de aluguel', ANUNCIO);
  assert.ok((await responder(db, turno, { texto: 'Legal!', conversaReal: true }, relogio)).ok);
  turno = await turnoDoLead('kkk');
  assert.ok((await responder(db, turno, { texto: 'Certo.', conversaReal: false }, relogio)).ok);
  assert.equal((await estado())[0], false);

  // A qualificação marca de novo neste turno, e a data continua a da primeira vez.
  turno = await turnoDoLead('ganho 8 mil e quero para março');
  await marcar('qualificacao');
  assert.ok((await responder(db, turno, { texto: 'Perfeito.', conversaReal: false }, relogio)).ok);
  assert.equal((await estado())[0], true);

  turno = await turnoDoLead('...');
  assert.ok((await responder(db, turno, { texto: 'Oi?', conversaReal: false }, relogio)).ok);
  assert.equal((await estado())[0], false);
});

test('a marca que a versão anterior gravou sem a data, no deploy, se completa no responder seguinte', async () => {
  const turno = await turnoDoLead('moro de aluguel', ANUNCIO);
  await pool.query(`UPDATE "Conversas" SET "conversaReal" = true`);
  assert.ok((await responder(db, turno, { texto: 'Legal!', conversaReal: true }, relogio)).ok);
  assert.deepEqual(await estado(), [true, relogio.agora()]);
  assert.deepEqual(await eventos(), ['LeadSubmitted', 'ViewContent']);
});
