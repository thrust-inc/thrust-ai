import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead, PHONE_NUMBER_ID, TELEFONE_LEAD } from '../conversa.ts';
import { criarDb, relogioFixo, pegarTurnPendente, responder, obterConversaDoLead } from '../../../src/index.ts';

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

test('lead sem conversa no número devolve null', async () => {
  assert.equal(await obterConversaDoLead(db, { phoneNumberId: PHONE_NUMBER_ID, telefone: TELEFONE_LEAD }), null);
});

test('devolve as mensagens na ordem, o estado da conversa e se há turno rodando', async () => {
  await receberTexto(db, relogio, 'oi');
  const conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);

  let c = await obterConversaDoLead(db, { phoneNumberId: PHONE_NUMBER_ID, telefone: TELEFONE_LEAD });
  assert.equal(c?.digitando, true);
  assert.equal(c?.status, 'ativa');

  await responder(db, { turnId: pego.id, workerId: 'A' }, { texto: 'Oi! Tudo bem?' }, relogio);
  await pool.query(`UPDATE "Turns" SET status = 'ok'`);
  c = await obterConversaDoLead(db, { phoneNumberId: PHONE_NUMBER_ID, telefone: TELEFONE_LEAD });
  assert.equal(c?.digitando, false);
  assert.deepEqual(
    c?.mensagens.map((m) => [m.direcao, m.origem, m.texto, m.status]),
    [
      ['entrada', 'lead', 'oi', null],
      ['saida', 'agente', 'Oi! Tudo bem?', 'pendente'],
    ],
  );
});
