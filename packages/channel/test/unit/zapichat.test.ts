// Contrato do adaptador do Zapichat: o que ele manda à API de parceiros e como lê a resposta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarCanalZapichat } from '../../src/index.ts';
import * as p from './whatsapp-payloads.ts';

const CANAL = 'aa665bbb-28d8-4a47-af72-827b188e15e6';
const BASE_URL = 'https://api.zapichat.test/public-api';

type Chamada = { url: string; init: RequestInit; corpo: Record<string, unknown> | null };

function canalCom(resposta: (c: Chamada) => Response | Promise<Response>, baseUrl = BASE_URL) {
  const chamadas: Chamada[] = [];
  const registros: string[] = [];
  const canal = criarCanalZapichat({
    apiKey: 'zpk_test_ab12cd34_segredo',
    channelId: CANAL,
    baseUrl,
    registrar: (linha) => registros.push(linha),
    fetch: async (url, init = {}) => {
      const corpo = typeof init.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      const chamada = { url: String(url), init, corpo };
      chamadas.push(chamada);
      return resposta(chamada);
    },
  });
  return { canal, chamadas, registros };
}

const json = (corpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json', ...headers } });
const aceita = () =>
  json(
    { message_id: 'm1', conversation_id: 'c1', channel_id: CANAL, status: 'sent', provider_message_id: 'wamid.NOVA' },
    202,
  );
const erro = (code: string, status: number, headers: Record<string, string> = {}) =>
  json(
    { error: { type: 'invalid_request', code, message: 'frase que pode mudar', request_id: 'req-123' } },
    status,
    headers,
  );
const cabecalho = (c: Chamada, nome: string) => new Headers(c.init.headers).get(nome);

const ENVIO = {
  mensagemId: '0193a1b2-0000-7000-8000-000000000001',
  phoneNumberId: p.PHONE_NUMBER_ID,
  destino: { telefone: p.TELEFONE, bsuid: p.BSUID },
};

// --- Opções ---

test('sem a chave, o canal ou o endereço da API, o adaptador não é criado', () => {
  const opcoes = { apiKey: 'zpk_test_x', channelId: CANAL, baseUrl: BASE_URL };
  for (const falta of ['apiKey', 'channelId', 'baseUrl'] as const) {
    assert.throws(() => criarCanalZapichat({ ...opcoes, [falta]: '' }), new RegExp(falta));
  }
});

// --- Envio ---

test('o texto sai por POST /v1/messages, com a chave, o canal e o id da Mensagem na Idempotency-Key', async () => {
  const { canal, chamadas } = canalCom(aceita);
  const r = await canal.enviarTexto({ ...ENVIO, texto: 'Olá!' });
  assert.deepEqual(r, { status: 'enviada', waMessageId: 'wamid.NOVA' });
  assert.equal(chamadas.length, 1);
  const [c] = chamadas;
  assert.equal(c!.url, `${BASE_URL}/v1/messages`);
  assert.equal(c!.init.method, 'POST');
  assert.equal(cabecalho(c!, 'authorization'), 'Bearer zpk_test_ab12cd34_segredo');
  assert.equal(cabecalho(c!, 'idempotency-key'), ENVIO.mensagemId);
  assert.deepEqual(c!.corpo, { channel_id: CANAL, to: p.TELEFONE, type: 'text', text: { body: 'Olá!' } });
});

test('a barra no fim do endereço da API não duplica', async () => {
  const { canal, chamadas } = canalCom(aceita, `${BASE_URL}/`);
  await canal.enviarTexto({ ...ENVIO, texto: 'Olá!' });
  assert.equal(chamadas[0]!.url, `${BASE_URL}/v1/messages`);
});

test('a mídia sai por media.url, com legenda e nome do arquivo', async () => {
  const { canal, chamadas } = canalCom(aceita);
  await canal.enviarMidia({
    ...ENVIO,
    tipo: 'documento',
    link: 'https://bucket.nyc3.digitaloceanspaces.com/planta.pdf?X-Amz-Signature=abc',
    legenda: 'Planta de 2 quartos',
    nomeArquivo: 'planta.pdf',
  });
  await canal.enviarMidia({ ...ENVIO, tipo: 'imagem', link: 'https://x.test/foto.jpg' });
  assert.deepEqual(chamadas[0]!.corpo, {
    channel_id: CANAL,
    to: p.TELEFONE,
    type: 'document',
    media: {
      url: 'https://bucket.nyc3.digitaloceanspaces.com/planta.pdf?X-Amz-Signature=abc',
      caption: 'Planta de 2 quartos',
      filename: 'planta.pdf',
    },
  });
  assert.deepEqual(chamadas[1]!.corpo, {
    channel_id: CANAL,
    to: p.TELEFONE,
    type: 'image',
    media: { url: 'https://x.test/foto.jpg' },
  });
});

test('o template sai com o nome, o idioma e os parâmetros nomeados do corpo', async () => {
  const { canal, chamadas } = canalCom(aceita);
  await canal.enviarTemplate({
    ...ENVIO,
    nome: 'visita_confirmacao',
    idioma: 'pt_BR',
    parametros: { nome: 'Marina', produto: 'Torre Bela Vista' },
  });
  assert.deepEqual(chamadas[0]!.corpo, {
    channel_id: CANAL,
    to: p.TELEFONE,
    type: 'template',
    template: {
      name: 'visita_confirmacao',
      language: 'pt_BR',
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', parameter_name: 'nome', text: 'Marina' },
            { type: 'text', parameter_name: 'produto', text: 'Torre Bela Vista' },
          ],
        },
      ],
    },
  });
});

test('lead só com BSUID não tem como receber pelo Zapichat: falhou, sem chamar a API', async () => {
  const { canal, chamadas } = canalCom(aceita);
  const r = await canal.enviarTexto({ ...ENVIO, destino: { telefone: null, bsuid: p.BSUID }, texto: 'Olá!' });
  assert.deepEqual(r, { status: 'falhou', codigoErro: 'zapichat_sem_telefone' });
  assert.equal(chamadas.length, 0);
});

// --- Resposta do envio ---

test('timeout ou conexão caída repete: a mesma chave devolve a resposta original, sem duplicar', async () => {
  const { canal } = canalCom(() => {
    throw new Error('fetch failed');
  });
  assert.deepEqual(await canal.enviarTexto({ ...ENVIO, texto: 'Olá!' }), {
    status: 'repetir',
    codigoErro: 'zapichat_sem_resposta',
    esperaMinimaMs: 0,
  });
});

test('a resposta repetida pela Idempotency-Key vale como a original', async () => {
  const { canal } = canalCom(
    () =>
      new Response(JSON.stringify({ status: 'sent', provider_message_id: 'wamid.ORIGINAL' }), {
        status: 202,
        headers: { 'idempotency-replayed': 'true' },
      }),
  );
  assert.deepEqual(await canal.enviarTexto({ ...ENVIO, texto: 'Olá!' }), {
    status: 'enviada',
    waMessageId: 'wamid.ORIGINAL',
  });
});

test('erros passageiros repetem, esperando o Retry-After quando ele vem', async () => {
  const casos: [Response, string, number][] = [
    [erro('partner_rate_limited', 429, { 'retry-after': '42' }), 'partner_rate_limited', 42_000],
    [erro('channel_rate_limited', 429, { 'retry-after': '7' }), 'channel_rate_limited', 7000],
    [erro('request_in_progress', 409, { 'retry-after': '2' }), 'request_in_progress', 2000],
    [erro('send_failed', 502), 'send_failed', 0],
    [new Response('bad gateway', { status: 503 }), 'http_503', 0],
  ];
  for (const [resposta, codigoErro, esperaMinimaMs] of casos) {
    const { canal } = canalCom(() => resposta);
    assert.deepEqual(
      await canal.enviarTexto({ ...ENVIO, texto: 'Olá!' }),
      { status: 'repetir', codigoErro, esperaMinimaMs },
      codigoErro,
    );
  }
});

test('recusas definitivas marcam falhou com o code do Zapichat', async () => {
  const casos: [string, number][] = [
    ['outside_service_window', 403],
    ['contact_opted_out', 403],
    ['template_not_approved', 403],
    ['channel_disconnected', 409],
    ['channel_not_connected', 409],
    ['channel_credentials_missing', 409],
    ['organization_blocked', 403],
    ['send_rejected', 403],
    ['idempotency_key_required', 400],
  ];
  for (const [code, status] of casos) {
    const { canal } = canalCom(() => erro(code, status));
    assert.deepEqual(
      await canal.enviarTexto({ ...ENVIO, texto: 'Olá!' }),
      { status: 'falhou', codigoErro: code },
      code,
    );
  }
});

test('a recusa fica no registro com o code e o request_id, sem a mensagem nem o telefone', async () => {
  const { canal, registros } = canalCom(() => erro('send_rejected', 403));
  await canal.enviarTexto({ ...ENVIO, texto: 'Texto do lead' });
  assert.equal(registros.length, 1);
  assert.match(registros[0]!, /send_rejected/);
  assert.match(registros[0]!, /req-123/);
  assert.doesNotMatch(registros[0]!, /Texto do lead/);
  assert.doesNotMatch(registros[0]!, new RegExp(p.TELEFONE));
});

test('code desconhecido é tratado pelo status HTTP', async () => {
  const novo4xx = canalCom(() => erro('codigo_novo', 400));
  assert.deepEqual(await novo4xx.canal.enviarTexto({ ...ENVIO, texto: 'x' }), {
    status: 'falhou',
    codigoErro: 'codigo_novo',
  });
  const novo5xx = canalCom(() => erro('codigo_novo', 500));
  assert.deepEqual(await novo5xx.canal.enviarTexto({ ...ENVIO, texto: 'x' }), {
    status: 'repetir',
    codigoErro: 'codigo_novo',
    esperaMinimaMs: 0,
  });
});

test('a chave reusada com outro corpo (mídia com a URL assinada de novo) marca falhou, sem reenviar', async () => {
  const { canal } = canalCom(() => erro('idempotency_key_reused', 422));
  assert.deepEqual(await canal.enviarMidia({ ...ENVIO, tipo: 'imagem', link: 'https://x.test/foto.jpg' }), {
    status: 'falhou',
    codigoErro: 'zapichat_chave_reusada',
  });
});

test('aceite sem o wamid repete: sem ele não há como casar o status', async () => {
  const { canal } = canalCom(() => json({ status: 'sent' }, 202));
  assert.deepEqual(await canal.enviarTexto({ ...ENVIO, texto: 'Olá!' }), {
    status: 'repetir',
    codigoErro: 'zapichat_sem_wamid',
    esperaMinimaMs: 0,
  });
});

// --- Leitura, digitação e mídia recebida ---

test('lê o envelope do próprio canal e também o webhook direto da Meta', () => {
  const { canal } = canalCom(aceita);
  const valor = ((p.texto.entry as Record<string, unknown>[])[0]!.changes as Record<string, unknown>[])[0]!
    .value as Record<string, unknown>;
  const envelope = {
    event: 'message.received',
    channel_id: CANAL,
    occurred_at: '2026-12-03T21:40:12.512Z',
    data: { message: (valor.messages as unknown[])[0], contacts: valor.contacts, metadata: valor.metadata },
  };
  assert.equal(canal.lerEventos(envelope).length, 1);
  assert.equal(canal.lerEventos(p.texto).length, 1);
  assert.equal(canal.lerEventos({ ...envelope, channel_id: 'outro' }).length, 0);
});

test('o indicador de digitação não existe no Zapichat: não chama a API', async () => {
  const { canal, chamadas } = canalCom(aceita);
  await canal.digitando({ phoneNumberId: p.PHONE_NUMBER_ID, waMessageId: 'wamid.TEXTO' });
  assert.equal(chamadas.length, 0);
});

test('a mídia do lead é baixada pelo proxy, num GET só, com o canal na query', async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const { canal, chamadas } = canalCom(
    () => new Response(bytes, { status: 200, headers: { 'content-type': 'audio/ogg' } }),
  );
  const midia = await canal.baixarMidia({ phoneNumberId: p.PHONE_NUMBER_ID, waMediaId: '1908647269898587' });
  assert.deepEqual(midia, { bytes, mime: 'audio/ogg' });
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0]!.url, `${BASE_URL}/v1/media/1908647269898587?channel_id=${CANAL}`);
  assert.equal(cabecalho(chamadas[0]!, 'authorization'), 'Bearer zpk_test_ab12cd34_segredo');
});

test('mídia que o proxy não entrega lança erro com o status e o code', async () => {
  const { canal } = canalCom(() => erro('media_not_found', 404));
  await assert.rejects(
    canal.baixarMidia({ phoneNumberId: p.PHONE_NUMBER_ID, waMediaId: '1' }),
    /HTTP 404.*media_not_found/,
  );
});
