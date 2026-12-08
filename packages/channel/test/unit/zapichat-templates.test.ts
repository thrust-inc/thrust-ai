// Listagem dos templates do canal pelo Zapichat, para a sincronização da tabela Templates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listarTemplatesZapichat } from '../../src/index.ts';

const CANAL = 'aa665bbb-28d8-4a47-af72-827b188e15e6';
const BASE_URL = 'https://api.zapichat.test/public-api';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

// O Zapichat repassa os campos da Meta, lidos na hora.
const CONFIRMACAO = {
  id: '1',
  name: 'visita_confirmacao',
  language: 'pt_BR',
  category: 'UTILITY',
  status: 'APPROVED',
  components: [
    { type: 'BODY', text: 'Olá, {{nome}}! Você confirma a visita ao {{produto}}?' },
    { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirmo' }] },
  ],
  rejected_reason: null,
  quality_score: null,
};
const LEMBRETE = {
  id: '2',
  name: 'visita_lembrete',
  language: 'pt_BR',
  category: 'UTILITY',
  status: 'PENDING',
  components: [{ type: 'HEADER', format: 'IMAGE' }],
};

function listar(resposta: () => Response, baseUrl = BASE_URL) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const promessa = listarTemplatesZapichat({
    apiKey: 'zpk_test_ab12cd34_segredo',
    channelId: CANAL,
    baseUrl,
    fetch: async (url, init = {}) => {
      chamadas.push({ url: String(url), init });
      return resposta();
    },
  });
  return { promessa, chamadas };
}

test('lista os templates do canal, com nome, idioma, categoria, status e o texto do corpo', async () => {
  const { promessa, chamadas } = listar(
    () => json({ data: [CONFIRMACAO, LEMBRETE], channel_id: CANAL }),
    `${BASE_URL}/`,
  );
  assert.deepEqual(await promessa, [
    {
      nome: 'visita_confirmacao',
      idioma: 'pt_BR',
      categoria: 'UTILITY',
      status: 'APPROVED',
      corpo: 'Olá, {{nome}}! Você confirma a visita ao {{produto}}?',
    },
    { nome: 'visita_lembrete', idioma: 'pt_BR', categoria: 'UTILITY', status: 'PENDING', corpo: null },
  ]);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0]!.url, `${BASE_URL}/v1/channels/${CANAL}/templates?limit=200`);
  assert.equal(new Headers(chamadas[0]!.init.headers).get('authorization'), 'Bearer zpk_test_ab12cd34_segredo');
});

test('conta sem templates devolve lista vazia', async () => {
  assert.deepEqual(await listar(() => json({ data: [], channel_id: CANAL })).promessa, []);
});

test('resposta recusada, fora do formato ou com template malformado lança erro: a lista sai inteira ou não sai', async () => {
  await assert.rejects(
    listar(() => json({ error: { code: 'channel_not_found' } }, 404)).promessa,
    /HTTP 404.*channel_not_found/,
  );
  await assert.rejects(listar(() => json({ channel_id: CANAL })).promessa, /fora do formato/);
  await assert.rejects(listar(() => json({ data: [{ name: 'sem_status' }] })).promessa, /fora do formato/);
});
