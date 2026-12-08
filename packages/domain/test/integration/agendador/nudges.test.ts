// Agendador, nudges (spec, "Janela de 24 horas e mensagens iniciadas pela Thrust"): até 3 por
// janela, o primeiro 2 h depois da última mensagem do lead e cada um 2 h depois do anterior, com
// silêncio das 22h às 8h no fuso do produto.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, jobsDa, apagarJobs, conversaDoLead, turnsDa } from '../conversa.ts';
import { criarDb, relogioFixo, executarAgendador } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const HORA = 3600_000;
// 9h em São Paulo.
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let produtoId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  ({ produtoId } = await criarCanal(pool));
  relogio = relogioFixo(T0);
  await leadEscreve();
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const encerrarTurns = () => pool.query(`UPDATE "Turns" SET status = 'ok' WHERE "conversaId" = $1`, [conversaId]);
/** O lead escreve agora, e o turno dele termina. */
async function leadEscreve() {
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  await encerrarTurns();
  await apagarJobs(pool);
}
const rodar = () => executarAgendador(db, relogio);
const nudges = async () => (await turnsDa(pool, conversaId)).filter((t) => t.trigger === 'nudge').length;
const conversa = () => conversaDoLead(pool);
const qualificar = async (status: string) => {
  const { leadId } = await conversa();
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3::"StatusQualificacao", now())
     ON CONFLICT ("leadId", "produtoId") DO UPDATE SET status = EXCLUDED.status`,
    [leadId, produtoId, status],
  );
};

test('o primeiro nudge sai 2 h depois da última mensagem do lead, como Turn', async () => {
  relogio.avancar(2 * HORA - 60_000);
  await rodar();
  assert.equal(await nudges(), 0);

  relogio.avancar(60_000);
  await rodar();
  await rodar();
  assert.equal(await nudges(), 1);
  const c = await conversa();
  assert.deepEqual([c.nudgesEnviados, c.dataUltimoNudge], [1, relogio.agora()]);
  assert.deepEqual(
    (await jobsDa(pool, 'rodarTurno')).map((j) => j.payload),
    [{ conversaId }],
  );
});

test('cada nudge seguinte sai 2 h depois do anterior, até 3', async () => {
  for (let n = 1; n <= 3; n++) {
    relogio.avancar(2 * HORA - 60_000);
    await rodar();
    assert.equal(await nudges(), n - 1, `um minuto antes do nudge ${n}`);
    relogio.avancar(60_000);
    await rodar();
    assert.equal(await nudges(), n);
    await encerrarTurns();
  }
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 3);
  assert.equal((await conversa()).nudgesEnviados, 3);
});

test('quando o lead escreve, a contagem recomeça da mensagem dele', async () => {
  relogio.avancar(2 * HORA);
  await rodar();
  await encerrarTurns();
  relogio.avancar(30 * 60_000);
  await leadEscreve();
  // O Controle zera os nudges quando o turno do lead roda (retomarConversa).
  await pool.query(`UPDATE "Conversas" SET "nudgesEnviados" = 0 WHERE id = $1`, [conversaId]);
  relogio.avancar(2 * HORA - 60_000);
  await rodar();
  assert.equal(await nudges(), 1);
  relogio.avancar(60_000);
  await rodar();
  assert.equal(await nudges(), 2);
});

test('das 22h às 8h no fuso do produto nada sai, e o nudge que caiu no silêncio sai às 8h', async () => {
  // O lead escreve às 21h em São Paulo: o nudge cairia às 23h.
  relogio.avancar(12 * HORA);
  await leadEscreve();
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 0);
  // 7h59.
  relogio.avancar(8 * HORA + 59 * 60_000);
  await rodar();
  assert.equal(await nudges(), 0);
  // 8h: a janela ainda está aberta (11 h desde a mensagem).
  relogio.avancar(60_000);
  await rodar();
  assert.equal(await nudges(), 1);
});

test('com a janela fechada, o nudge não sai', async () => {
  relogio.avancar(24 * HORA);
  await rodar();
  assert.equal(await nudges(), 0);
});

for (const [nome, sql] of [
  ['em com_humano', `UPDATE "Conversas" SET status = 'com_humano'`],
  ['com opt-out', `UPDATE "Conversas" SET "dataOptOut" = now()`],
  ['com pedido de opt-out pendente', `UPDATE "Conversas" SET "dataPedidoOptOut" = now()`],
] as const) {
  test(`${nome}, o nudge não sai`, async () => {
    await pool.query(sql);
    relogio.avancar(2 * HORA);
    await rodar();
    assert.equal(await nudges(), 0);
    assert.equal((await conversa()).nudgesEnviados, 0);
  });
}

test('lead desqualificado não recebe nudge; em andamento, qualificado ou ainda sem qualificação recebe (A12)', async () => {
  await qualificar('desqualificado');
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 0);

  await qualificar('em_andamento');
  await rodar();
  assert.equal(await nudges(), 1);
});

test('com um Turn pendente na conversa, o nudge espera e não conta (A2)', async () => {
  relogio.avancar(2 * HORA);
  await receberTexto(db, relogio, 'voltei');
  await rodar();
  assert.equal(await nudges(), 0);
  assert.equal((await conversa()).nudgesEnviados, 0);
});
