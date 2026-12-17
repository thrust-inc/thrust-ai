// Agendador, nudges (spec, "Janela de 24 horas e mensagens iniciadas pela Thrust"): até 3 por
// janela, o primeiro 2 h depois da última mensagem do lead e cada um 2 h depois do anterior, com
// silêncio das 22h às 8h no fuso do produto. Só para a conversa que o agente marcou como real (A45).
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
let tenantId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  ({ produtoId, tenantId } = await criarCanal(pool));
  relogio = relogioFixo(T0);
  await leadEscreve();
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const encerrarTurns = () => pool.query(`UPDATE "Turns" SET status = 'ok' WHERE "conversaId" = $1`, [conversaId]);
const conversaReal = (real: boolean) =>
  pool.query(`UPDATE "Conversas" SET "conversaReal" = $2 WHERE id = $1`, [conversaId, real]);
/** O lead escreve agora, e o turno dele termina com a conversa marcada como real (A45). */
async function leadEscreve() {
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  await conversaReal(true);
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

/** A equipe responde ao lead agora. A conversa volta ao agente em seguida, como no Devolver. */
async function equipeResponde(o: { interna?: boolean } = {}) {
  await pool.query(
    `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, status, interna, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'saida', 'humano', 'oi, aqui é da equipe', 'enviada', $2, $3, $3)`,
    [conversaId, o.interna ?? false, relogio.agora()],
  );
}

test('com resposta da equipe depois do lead, o primeiro nudge conta 2 h da resposta da equipe', async () => {
  relogio.avancar(90 * 60_000);
  await equipeResponde();
  // 2 h depois do lead, mas só 30 min depois da equipe.
  relogio.avancar(30 * 60_000);
  await rodar();
  assert.equal(await nudges(), 0);
  relogio.avancar(2 * HORA - 30 * 60_000 - 60_000);
  await rodar();
  assert.equal(await nudges(), 0);
  relogio.avancar(60_000);
  await rodar();
  assert.equal(await nudges(), 1);
});

/** A equipe devolve a conversa ao agente agora, como grava o Devolver do painel. */
const equipeDevolve = () =>
  pool.query(
    `INSERT INTO "Eventos" (id, tipo, entidade, "entidadeId", ator, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), 'conversa_devolvida', 'Conversas', $1, 'usuario', $2, $2)`,
    [conversaId, relogio.agora()],
  );

test('com a devolução ao agente depois do lead, mesmo sem resposta da equipe, o primeiro nudge conta 2 h da devolução', async () => {
  relogio.avancar(90 * 60_000);
  await equipeDevolve();
  relogio.avancar(30 * 60_000);
  await rodar();
  assert.equal(await nudges(), 0);
  relogio.avancar(2 * HORA - 30 * 60_000 - 60_000);
  await rodar();
  assert.equal(await nudges(), 0);
  relogio.avancar(60_000);
  await rodar();
  assert.equal(await nudges(), 1);
});

test('a devolução antes da última mensagem do lead não muda a conta', async () => {
  await equipeDevolve();
  relogio.avancar(60_000);
  await leadEscreve();
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 1);
});

test('a resposta da equipe antes da última mensagem do lead e o marcador interno não mudam a conta', async () => {
  await equipeResponde({ interna: true });
  relogio.avancar(60_000);
  await equipeResponde();
  relogio.avancar(60_000);
  await leadEscreve();
  await equipeResponde({ interna: true });
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 1);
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

test('a conversa que o agente não marcou como real não recebe nudge, com ou sem qualificação (A45)', async () => {
  await conversaReal(false);
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 0);
  await qualificar('em_andamento');
  await rodar();
  assert.equal(await nudges(), 0);
  assert.equal((await conversa()).nudgesEnviados, 0);

  await conversaReal(true);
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

// Nudge com visita marcada (A38): vale o produto ativo da conversa.
const produtoAtivo = (id: string | null) =>
  pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, id]);
async function outroProduto(): Promise<string> {
  const { rows } = await pool.query(
    `INSERT INTO "Produtos" (id, "tenantId", nome, status, "financiamentosAceitos", "regioesAtendidas", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'Residencial Outro', 'ativo', '{}', '{}', now()) RETURNING id`,
    [tenantId],
  );
  return rows[0].id;
}
async function marcarVisita(noProduto: string): Promise<string> {
  const { leadId } = await conversa();
  const { rows } = await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, now()) RETURNING id`,
    [leadId, noProduto, conversaId, new Date(T0.getTime() + 48 * HORA)],
  );
  return rows[0].id;
}
const statusDaVisita = (id: string, status: string) =>
  pool.query(`UPDATE "Visitas" SET status = $2::"StatusVisita" WHERE id = $1`, [id, status]);

test('com visita agendada no produto ativo da conversa, nenhum nudge sai nem conta (A38)', async () => {
  await produtoAtivo(produtoId);
  await marcarVisita(produtoId);
  for (let n = 1; n <= 3; n++) {
    relogio.avancar(2 * HORA);
    await rodar();
    assert.equal(await nudges(), 0, `tentativa ${n}`);
  }
  const c = await conversa();
  assert.deepEqual([c.nudgesEnviados, c.dataUltimoNudge], [0, null]);
});

test('a visita remarcada continua bloqueando o nudge (A38)', async () => {
  await produtoAtivo(produtoId);
  const visitaId = await marcarVisita(produtoId);
  await pool.query(`UPDATE "Visitas" SET "dataHora" = $2 WHERE id = $1`, [
    visitaId,
    new Date(T0.getTime() + 72 * HORA),
  ]);
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 0);
});

test('com a visita em outro produto, ou com a conversa sem produto ativo, o nudge sai (A38)', async () => {
  // A conversa passou do produto da visita para outro.
  await marcarVisita(produtoId);
  await produtoAtivo(await outroProduto());
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 1);

  // Sem produto ativo, a visita não bloqueia.
  await produtoAtivo(null);
  relogio.avancar(2 * HORA);
  await encerrarTurns();
  await rodar();
  assert.equal(await nudges(), 2);
});

for (const status of ['realizada', 'nao_compareceu', 'cancelada', 'sem_resultado']) {
  test(`o nudge volta quando a visita sai de agendada: ${status} (A38)`, async () => {
    await produtoAtivo(produtoId);
    const visitaId = await marcarVisita(produtoId);
    relogio.avancar(2 * HORA);
    await rodar();
    assert.equal(await nudges(), 0);

    await statusDaVisita(visitaId, status);
    await rodar();
    assert.equal(await nudges(), 1);
  });
}

test('a visita de outro lead no mesmo produto não bloqueia o nudge (A38)', async () => {
  await produtoAtivo(produtoId);
  const { rows } = await pool.query(
    `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511900000000', now()) RETURNING id`,
  );
  await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, now())`,
    [rows[0].id, produtoId, conversaId, new Date(T0.getTime() + 48 * HORA)],
  );
  relogio.avancar(2 * HORA);
  await rodar();
  assert.equal(await nudges(), 1);
});

test('com o agente pausado, nenhum nudge sai (A51)', async () => {
  relogio.avancar(2 * HORA);
  await executarAgendador(db, relogio, { agentePausado: true });
  assert.equal(await nudges(), 0);
  assert.equal((await conversa()).nudgesEnviados, 0);
});
