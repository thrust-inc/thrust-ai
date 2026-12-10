// Envio de um evento de mensagens à Conversions API (A42, A43), no formato que a Meta aceitou no teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarEnvioEventosMeta } from '../../src/index.ts';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const EVENTO = {
  eventName: 'QualifiedLead',
  eventTime: new Date('2026-12-01T12:00:00Z'),
  ctwaClid: 'clid-1',
  wabaId: 'WABA1',
  datasetId: 'DS1',
};

function enviar(responder: () => Response | Promise<Response>, opcoes: { testEventCode?: string } = {}) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const envio = criarEnvioEventosMeta({
    token: 'token-de-teste',
    ...opcoes,
    fetch: async (url, init = {}) => {
      chamadas.push({ url: String(url), init });
      return responder();
    },
  });
  return { promessa: envio.enviar(EVENTO), chamadas };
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
