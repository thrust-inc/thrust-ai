import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  registrarToolCall,
  obterConsultasConversa,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const TOOLS = ['consultarProduto'];
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** Um turno inteiro: o lead escreve, o turno é pego, as tools são registradas e o turno termina. */
async function turnoCom(texto: string, chamadas: { callId: string; tool: string; result?: unknown }[]) {
  await receberTexto(db, relogio, texto);
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  const turno: TurnoEmCurso = { turnId: pego.id, workerId: 'A' };
  for (const c of chamadas) {
    relogio.avancar(100);
    await registrarToolCall(
      db,
      turno,
      { callId: c.callId, tool: c.tool, args: { tema: c.callId }, result: 'result' in c ? c.result : { ok: true } },
      relogio,
    );
  }
  await pool.query(`UPDATE "Turns" SET status = 'ok' WHERE id = $1`, [pego.id]);
  relogio.avancar(60_000);
  return turno;
}

test('devolve as chamadas das tools pedidas, na ordem, com os argumentos e o resultado', async () => {
  await turnoCom('quanto é o condomínio?', [
    { callId: 'c1', tool: 'consultarProduto', result: { ok: true, itens: [1] } },
    { callId: 'c2', tool: 'responder' },
  ]);
  await turnoCom('e a vaga?', [{ callId: 'c3', tool: 'consultarProduto' }]);

  const consultas = await obterConsultasConversa(db, conversaId, { tools: TOOLS });
  assert.deepEqual(
    consultas.map((c) => c.callId),
    ['c1', 'c3'],
  );
  assert.deepEqual(consultas[0], {
    callId: 'c1',
    tool: 'consultarProduto',
    args: { tema: 'c1' },
    result: { ok: true, itens: [1] },
    data: new Date(T0.getTime() + 5100),
  });
});

test('deixa de fora o turno em curso, as chamadas sem resultado e as anteriores ao início pedido', async () => {
  await turnoCom('oi', [{ callId: 'antiga', tool: 'consultarProduto' }]);
  const desde = relogio.agora();
  await turnoCom('quanto é o condomínio?', [
    { callId: 'boa', tool: 'consultarProduto' },
    { callId: 'sem-resultado', tool: 'consultarProduto', result: null },
  ]);
  const atual = await turnoCom('e a vaga?', [{ callId: 'do-turno', tool: 'consultarProduto' }]);

  const consultas = await obterConsultasConversa(db, conversaId, { tools: TOOLS, desde, excetoTurnId: atual.turnId });
  assert.deepEqual(
    consultas.map((c) => c.callId),
    ['boa'],
  );
});

test('não devolve chamadas de outra conversa', async () => {
  await turnoCom('oi', [{ callId: 'c1', tool: 'consultarProduto' }]);
  assert.deepEqual(await obterConsultasConversa(db, crypto.randomUUID(), { tools: TOOLS }), []);
});
