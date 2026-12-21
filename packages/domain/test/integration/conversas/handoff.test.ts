import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead, jobsDa, apagarJobs, mensagensDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  transferirParaHumano,
  encerrarConversa,
  enviarMensagem,
  TEXTOS_FIXOS,
  type CanalSaida,
  type ResultadoEnvio,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let canal: Awaited<ReturnType<typeof criarCanal>>;
let conversaId: string;
let leadId: string;
let turno: TurnoEmCurso;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'quero falar com uma pessoa');
  const c = await conversaDoLead(pool);
  conversaId = c.id;
  leadId = c.leadId;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const status = async () => (await conversaDoLead(pool)).status;
const AVISO = 'Vou chamar alguém da equipe para continuar com você por aqui. Só aguardar um pouco.';
const saidas = async () => (await mensagensDa(pool, conversaId, 'saida')).map((m) => [m.origem, m.texto, m.status]);
async function qualificar(st = 'qualificado') {
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`,
    [leadId, canal.produtoId, st],
  );
}

test('pedido de humano sem qualificação qualificado em nenhum produto é recusado com nao_qualificado', async () => {
  await qualificar('em_andamento');
  const r = await transferirParaHumano(db, turno, { motivo: 'pediu_humano', mensagem: AVISO }, relogio);
  assert.equal(r.ok ? null : r.codigo, 'nao_qualificado');
  assert.equal(await status(), 'ativa');
  assert.equal((await pool.query(`SELECT 1 FROM "Notificacoes"`)).rowCount, 0);
  assert.deepEqual(await saidas(), [], 'a recusa não envia nada ao lead');
});

test('lead qualificado que pede humano vai para com_humano, com o aviso e o Evento', async () => {
  await qualificar();
  const r = await transferirParaHumano(db, turno, { motivo: 'pediu_humano', mensagem: AVISO }, relogio);
  assert.ok(r.ok);
  assert.equal(await status(), 'com_humano');
  const aviso = (await pool.query(`SELECT tipo, payload FROM "Notificacoes"`)).rows[0];
  assert.deepEqual(aviso, { tipo: 'handoff', payload: { motivo: 'pediu_humano' } });
  assert.ok((await pool.query(`SELECT 1 FROM "Eventos" WHERE tipo = 'handoff'`)).rowCount);
  assert.deepEqual((await conversaDoLead(pool)).dataPrimeiraPassagem, relogio.agora());
});

test('irritação ou reclamação passa sem qualificação', async () => {
  const r = await transferirParaHumano(db, turno, { motivo: 'reclamacao', mensagem: AVISO }, relogio);
  assert.ok(r.ok);
  assert.equal(await status(), 'com_humano');
});

test('motivo desconhecido é parametro_invalido', async () => {
  const r = await transferirParaHumano(db, turno, { motivo: 'cansei' as never, mensagem: AVISO }, relogio);
  assert.equal(r.ok ? null : r.codigo, 'parametro_invalido');
});

test('a passagem grava e enfileira o aviso ao lead, na mesma transação, ligado ao turno (A39)', async () => {
  await qualificar();
  await apagarJobs(pool);
  const r = await transferirParaHumano(db, turno, { motivo: 'pediu_humano', mensagem: `  ${AVISO}  ` }, relogio);
  assert.deepEqual([r.ok, r.ok && r.mensagemEnviada], [true, true]);
  assert.equal(await status(), 'com_humano');
  assert.deepEqual(await saidas(), [['agente', AVISO, 'pendente']]);
  const [mensagem] = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(mensagem.turnId, turno.turnId);
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: mensagem.id }],
  );
});

test('o aviso da passagem chega ao lead: o envio sai com a conversa já em com_humano (A39)', async () => {
  await qualificar();
  await transferirParaHumano(db, turno, { motivo: 'pediu_humano', mensagem: AVISO }, relogio);
  const [mensagem] = await mensagensDa(pool, conversaId, 'saida');
  const enviados: string[] = [];
  const enviada: ResultadoEnvio = { status: 'enviada', waMessageId: 'wamid.aviso' };
  const canal: CanalSaida = {
    enviarTexto: async (envio) => {
      enviados.push(envio.texto);
      return enviada;
    },
    enviarMidia: async () => enviada,
    enviarTemplate: async () => enviada,
  };
  await enviarMensagem(db, mensagem.id, { canal, relogio });
  assert.deepEqual(enviados, [AVISO]);
  assert.deepEqual(await saidas(), [['agente', AVISO, 'enviada']]);
});

for (const [nome, mensagem] of [
  ['sem mensagem', undefined],
  ['com mensagem vazia', '   '],
  ['com mensagem que não é texto', 42],
  ['com mensagem acima do limite', 'a'.repeat(4097)],
] as const) {
  test(`a passagem ${nome} é parametro_invalido e não muda a conversa (A39)`, async () => {
    await qualificar();
    const r = await transferirParaHumano(db, turno, { motivo: 'pediu_humano', mensagem: mensagem as never }, relogio);
    assert.equal(r.ok ? null : r.codigo, 'parametro_invalido');
    assert.equal(await status(), 'ativa');
    assert.equal((await pool.query(`SELECT 1 FROM "Notificacoes"`)).rowCount, 0);
    assert.deepEqual(await saidas(), []);
  });
}

test('com a janela fechada, a passagem acontece e a mensagem não sai (A39)', async () => {
  await qualificar();
  await pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
    conversaId,
    new Date(T0.getTime() - 25 * 3600_000),
  ]);
  await apagarJobs(pool);
  const r = await transferirParaHumano(db, turno, { motivo: 'pediu_humano', mensagem: AVISO }, relogio);
  assert.deepEqual([r.ok, r.ok && r.mensagemEnviada], [true, false]);
  assert.equal(await status(), 'com_humano');
  assert.equal((await pool.query(`SELECT 1 FROM "Notificacoes" WHERE tipo = 'handoff'`)).rowCount, 1);
  assert.deepEqual(await saidas(), []);
  assert.deepEqual(await jobsDa(pool, 'enviarMensagem'), []);
});

test('encerrarConversa com opt_out envia a pergunta de confirmação e não encerra a conversa (B7)', async () => {
  const r = await encerrarConversa(db, turno, { motivo: 'opt_out' }, relogio);
  assert.ok(r.ok);
  const c = await conversaDoLead(pool);
  assert.equal(c.status, 'ativa');
  assert.equal(c.dataOptOut, null);
  assert.ok(c.dataPedidoOptOut);
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => [m.origem, m.texto]),
    [['sistema', TEXTOS_FIXOS.confirmacaoOptOut]],
  );
  // Chamar de novo, com o pedido pendente, não repete a pergunta.
  await encerrarConversa(db, turno, { motivo: 'opt_out' }, relogio);
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 1);
});

test('encerrarConversa sem motivo opt_out é parametro_invalido', async () => {
  const r = await encerrarConversa(db, turno, { motivo: 'outro' as never }, relogio);
  assert.equal(r.ok ? null : r.codigo, 'parametro_invalido');
});

// Conversa conduzida por um modelo de atendimento: os motivos vêm da definição.
const MOTIVOS = ['imovel_proprio', 'pediu_pessoa', 'confirmar_horario'];

test('no modelo de atendimento, a passagem usa os motivos da definição e não exige lead qualificado', async () => {
  const r = await transferirParaHumano(
    db,
    turno,
    { motivo: 'pediu_pessoa', mensagem: AVISO, modelo: { motivos: MOTIVOS, devida: null } },
    relogio,
  );
  assert.ok(r.ok);
  assert.equal(await status(), 'com_humano');
  const aviso = (await pool.query(`SELECT tipo, payload FROM "Notificacoes"`)).rows[0];
  assert.deepEqual(aviso, { tipo: 'handoff', payload: { motivo: 'pediu_pessoa' } });
  assert.deepEqual(await saidas(), [['agente', AVISO, 'pendente']]);
});

test('no modelo de atendimento, motivo fora da definição é recusado, com os motivos que valem', async () => {
  const r = await transferirParaHumano(
    db,
    turno,
    { motivo: 'pediu_humano', mensagem: AVISO, modelo: { motivos: MOTIVOS, devida: null } },
    relogio,
  );
  assert.ok(!r.ok);
  assert.equal(r.codigo, 'parametro_invalido');
  assert.match(r.orientacao, /imovel_proprio, pediu_pessoa, confirmar_horario/);
  assert.equal(await status(), 'ativa');
});

test('com passagem devida, o motivo gravado é o dela, seja qual for o que o agente informou', async () => {
  const r = await transferirParaHumano(
    db,
    turno,
    { motivo: 'pediu_pessoa', mensagem: AVISO, modelo: { motivos: MOTIVOS, devida: 'imovel_proprio' } },
    relogio,
  );
  assert.ok(r.ok);
  const aviso = (await pool.query(`SELECT payload FROM "Notificacoes"`)).rows[0];
  assert.deepEqual(aviso.payload, { motivo: 'imovel_proprio' });
});
