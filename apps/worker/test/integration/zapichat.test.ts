// Caminho inteiro pelo Zapichat, com o pipeline real: o envelope do webhook vira mensagem do lead,
// a resposta sai pela API de parceiros e o status volta pelo webhook. Só o HTTP é falso.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../../packages/domain/test/integration/banco.ts';
import {
  criarDb,
  garantirNumero,
  pegarTurnPendente,
  registrarEventoEntrada,
  relogioFixo,
  responder,
} from '@thrust/domain';
import { criarCanalRoteado, criarCanalSimulador, criarCanalZapichat } from '@thrust/channel';
import { criarTasks } from '../../src/tasks/index.ts';
import { helpersFalsos } from './apoio.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const CANAL = 'aa665bbb-28d8-4a47-af72-827b188e15e6';
const PHONE_NUMBER_ID = '106540352242922';
const TELEFONE = '5511988887777';
const T0 = new Date(1796731200 * 1000);
let relogio: ReturnType<typeof relogioFixo>;
let chamadas: { url: string; chave: string | null; corpo: Record<string, unknown> }[];
let tasks: ReturnType<typeof criarTasks>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(T0);
  await garantirNumero(db, { wabaId: '102290129340398', phoneNumberId: PHONE_NUMBER_ID }, relogio);
  chamadas = [];
  const zapichat = criarCanalZapichat({
    apiKey: 'zpk_test_ab12cd34_segredo',
    channelId: CANAL,
    baseUrl: 'https://api.zapichat.test/public-api',
    fetch: async (url, init = {}) => {
      chamadas.push({
        url: String(url),
        chave: new Headers(init.headers).get('idempotency-key'),
        corpo: JSON.parse(String(init.body)) as Record<string, unknown>,
      });
      return new Response(JSON.stringify({ status: 'sent', provider_message_id: 'wamid.SAIDA' }), { status: 202 });
    },
  });
  tasks = criarTasks({
    db,
    relogio,
    canal: criarCanalRoteado({ simulador: criarCanalSimulador(), whatsapp: zapichat }),
    modelo: {} as never,
    workerId: 'A',
  });
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const envelope = (event: string, data: Record<string, unknown>) => ({
  event,
  channel_id: CANAL,
  occurred_at: T0.toISOString(),
  data,
});
const recebida = (id: string, extra: Record<string, unknown> = {}) =>
  envelope('message.received', {
    message: { id, from: TELEFONE, type: 'text', text: { body: 'Oi, vi o anúncio' }, timestamp: '1796731200' },
    contacts: [{ wa_id: TELEFONE, profile: { name: 'Marina Souza' } }],
    metadata: { phone_number_id: PHONE_NUMBER_ID, display_phone_number: '551140028922' },
    ...extra,
  });

/** O que o webhook faz com a entrega, e depois a task que o job dispara. */
async function receber(payload: unknown): Promise<void> {
  const { id } = await registrarEventoEntrada(db, payload, relogio);
  await tasks.processarEvento!({ eventoId: id }, helpersFalsos());
}
const mensagens = async () =>
  (
    await pool.query(
      `SELECT id, direcao, origem, texto, "waMessageId", status, "statusEntrega" FROM "Mensagens" ORDER BY "createdAt", id`,
    )
  ).rows as Record<string, string | null>[];

test('a mensagem do lead chega pelo envelope, a resposta sai com a Idempotency-Key e o status volta', async () => {
  await receber(recebida('wamid.ENTRADA'));
  const [entrada] = await mensagens();
  assert.deepEqual(
    { direcao: entrada?.direcao, origem: entrada?.origem, texto: entrada?.texto, waMessageId: entrada?.waMessageId },
    { direcao: 'entrada', origem: 'lead', texto: 'Oi, vi o anúncio', waMessageId: 'wamid.ENTRADA' },
  );

  // O turno do lead responde, e a SAÍDA envia pelo canal do número.
  const { rows } = await pool.query<{ id: string }>(`SELECT id FROM "Conversas"`);
  const conversaId = rows[0]!.id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  const r = await responder(db, { turnId: pego.id, workerId: 'A' }, { texto: 'Olá, Marina!' }, relogio);
  assert.ok(r.ok);
  await tasks.enviarMensagem!({ mensagemId: r.mensagemId }, helpersFalsos());

  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0]!.url, 'https://api.zapichat.test/public-api/v1/messages');
  assert.equal(chamadas[0]!.chave, r.mensagemId);
  assert.deepEqual(chamadas[0]!.corpo, {
    channel_id: CANAL,
    to: TELEFONE,
    type: 'text',
    text: { body: 'Olá, Marina!' },
  });
  let saida = (await mensagens()).find((m) => m.id === r.mensagemId);
  assert.deepEqual(
    { status: saida?.status, waMessageId: saida?.waMessageId },
    { status: 'enviada', waMessageId: 'wamid.SAIDA' },
  );

  // O status de entrega casa pelo wamid que o envio devolveu.
  await receber(
    envelope('message.status', {
      status: { id: 'wamid.SAIDA', status: 'delivered', timestamp: '1796731260', recipient_id: TELEFONE },
      metadata: { phone_number_id: PHONE_NUMBER_ID },
    }),
  );
  saida = (await mensagens()).find((m) => m.id === r.mensagemId);
  assert.equal(saida?.statusEntrega, 'entregue');
});

test('a mesma entrega repetida pelo Zapichat não duplica a mensagem', async () => {
  await receber(recebida('wamid.ENTRADA'));
  await receber(recebida('wamid.ENTRADA'));
  assert.equal((await mensagens()).length, 1);
});

test('o eco do celular do dono do número e os eventos de canal não viram mensagem', async () => {
  await receber(recebida('wamid.ECO', { echo: true, direction: 'outbound' }));
  await receber(envelope('channel.connected', { status: 'connected', phone_number_id: PHONE_NUMBER_ID }));
  await receber(
    envelope('template.status_changed', { template: { name: 'x', language: 'pt_BR', status: 'APPROVED' } }),
  );
  assert.deepEqual(await mensagens(), []);
  const { rows } = await pool.query(`SELECT 1 FROM "EventosEntrada" WHERE "dataProcessamento" IS NULL`);
  assert.equal(rows.length, 0, 'todo evento fica processado, mesmo sem efeito');
});

test('canal desconectado fica registrado como erro do canal', async () => {
  await receber(
    envelope('channel.disconnected', {
      status: 'disconnected',
      phone_number_id: PHONE_NUMBER_ID,
      reason: 'deauthorized',
    }),
  );
  const { rows } = await pool.query<{ dados: unknown }>(`SELECT dados FROM "Eventos" WHERE tipo = 'erro_canal'`);
  assert.deepEqual(
    rows.map((e) => e.dados),
    [{ codigo: 'zapichat_disconnected_deauthorized', detalhe: null }],
  );
});
