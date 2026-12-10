// Envio de um evento de mensagens à Conversions API (A42, A43), no formato que a Meta aceitou no teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { criarEnvioEventosMeta } from '../../src/index.ts';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const EVENTO = {
  destino: 'mensagens' as const,
  eventName: 'QualifiedLead',
  eventTime: new Date('2026-12-01T12:00:00Z'),
  ctwaClid: 'clid-1',
  wabaId: 'WABA1',
  datasetId: 'DS1',
};

function enviar(
  responder: () => Response | Promise<Response>,
  opcoes: { testEventCode?: string } = {},
  evento: Parameters<ReturnType<typeof criarEnvioEventosMeta>['enviar']>[0] = EVENTO,
) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const envio = criarEnvioEventosMeta({
    token: 'token-de-teste',
    ...opcoes,
    fetch: async (url, init = {}) => {
      chamadas.push({ url: String(url), init });
      return responder();
    },
  });
  return { promessa: envio.enviar(evento), chamadas };
}

test('o evento vai para o conjunto de dados, com a origem business_messaging, a WABA e o ctwa_clid', async () => {
  const resposta = { events_received: 1, fbtrace_id: 'x' };
  const { promessa, chamadas } = enviar(() => json(resposta));
  assert.deepEqual(await promessa, { status: 'enviado', resposta });
  const [{ url, init }] = chamadas as [{ url: string; init: RequestInit }];
  assert.match(url, /^https:\/\/graph\.facebook\.com\/v[\d.]+\/DS1\/events$/);
  assert.equal(init.method, 'POST');
  assert.equal(new Headers(init.headers).get('authorization'), 'Bearer token-de-teste');
  assert.deepEqual(JSON.parse(String(init.body)), {
    data: [
      {
        event_name: 'QualifiedLead',
        event_time: 1796126400,
        action_source: 'business_messaging',
        messaging_channel: 'whatsapp',
        user_data: { whatsapp_business_account_id: 'WABA1', ctwa_clid: 'clid-1' },
      },
    ],
  });
});

test('com o código de teste configurado, o evento sai como evento de teste', async () => {
  const { promessa, chamadas } = enviar(() => json({ events_received: 1 }), { testEventCode: 'TEST123' });
  await promessa;
  assert.equal(JSON.parse(String(chamadas[0]!.init.body)).test_event_code, 'TEST123');
});

test('recusa da Meta é definitiva, a não ser que ela diga que é passageira', async () => {
  const invalido = { error: { code: 100, error_subcode: 2804087, is_transient: false } };
  assert.deepEqual(await enviar(() => json(invalido, 400)).promessa, { status: 'recusado', resposta: invalido });
  const passageiro = { error: { code: 2, is_transient: true } };
  assert.deepEqual(await enviar(() => json(passageiro, 400)).promessa, { status: 'passageiro', resposta: passageiro });
  assert.equal((await enviar(() => json({ error: {} }, 500)).promessa).status, 'passageiro');
  assert.equal((await enviar(() => json({ error: {} }, 429)).promessa).status, 'passageiro');
  assert.equal((await enviar(() => json({ error: { code: 190 } }, 401)).promessa).status, 'recusado');
});

test('sem resposta no prazo, o envio é incerto; conexão que não abriu é passageira', async () => {
  const prazo = () => Promise.reject(new DOMException('prazo', 'TimeoutError'));
  assert.deepEqual(await enviar(prazo).promessa, { status: 'incerto' });
  const rede = () => Promise.reject(new TypeError('fetch failed'));
  assert.deepEqual(await enviar(rede).promessa, { status: 'passageiro', resposta: null });
});

test('o evento offline vai com a origem physical_store e o telefone do lead em hash, sem o número em claro (A44)', async () => {
  const offline = {
    destino: 'offline' as const,
    eventName: 'Schedule',
    eventTime: new Date('2026-12-01T12:00:00Z'),
    telefone: '+55 (11) 99999-0000',
    datasetId: 'DS1',
  };
  const { promessa, chamadas } = enviar(() => json({ events_received: 1 }), {}, offline);
  assert.equal((await promessa).status, 'enviado');
  const corpo = String(chamadas[0]!.init.body);
  assert.match(chamadas[0]!.url, /\/DS1\/events$/);
  assert.deepEqual(JSON.parse(corpo), {
    data: [
      {
        event_name: 'Schedule',
        event_time: 1796126400,
        action_source: 'physical_store',
        // Só dígitos, com o código do país, como a Meta pede antes do SHA-256.
        user_data: { ph: [createHash('sha256').update('5511999990000').digest('hex')] },
      },
    ],
  });
  assert.ok(!corpo.includes('99999'), 'o telefone não sai em claro');
});
