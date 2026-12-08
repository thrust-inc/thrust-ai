// Listagem dos templates da conta (WABA) na Graph API, para a sincronização da tabela Templates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listarTemplatesWhatsapp } from '../../src/index.ts';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

// Como a Meta devolve um template de parâmetros nomeados (resposta real, com os ids trocados).
const CONFIRMACAO = {
  name: 'visita_confirmacao',
  status: 'APPROVED',
  category: 'UTILITY',
  language: 'pt_BR',
  parameter_format: 'NAMED',
  components: [
    {
      type: 'BODY',
      text: 'Olá, {{nome}}! Você confirma a visita ao {{produto}}?',
      example: { body_text_named_params: [{ param_name: 'nome', example: 'Ana' }] },
    },
    { type: 'BUTTONS', buttons: [{ type: 'QUICK_REPLY', text: 'Confirmo' }] },
  ],
  id: '1',
};
const LEMBRETE = {
  name: 'visita_lembrete',
  status: 'PENDING',
  category: 'UTILITY',
  language: 'pt_BR',
  components: [{ type: 'BODY', text: 'Oi, {{nome}}!' }],
  id: '2',
};

function listar(respostas: (url: string) => Response) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const promessa = listarTemplatesWhatsapp({
    token: 'token-de-teste',
    wabaId: 'WABA1',
    fetch: async (url, init = {}) => {
      chamadas.push({ url: String(url), init });
      return respostas(String(url));
    },
  });
  return { promessa, chamadas };
}

test('lista os templates da conta, com nome, idioma, categoria, status e o texto do corpo', async () => {
  const { promessa, chamadas } = listar(() => json({ data: [CONFIRMACAO, LEMBRETE] }));
  assert.deepEqual(await promessa, [
    {
      nome: 'visita_confirmacao',
      idioma: 'pt_BR',
      categoria: 'UTILITY',
      status: 'APPROVED',
      corpo: 'Olá, {{nome}}! Você confirma a visita ao {{produto}}?',
    },
    { nome: 'visita_lembrete', idioma: 'pt_BR', categoria: 'UTILITY', status: 'PENDING', corpo: 'Oi, {{nome}}!' },
  ]);
  assert.equal(chamadas.length, 1);
  const url = new URL(chamadas[0]!.url);
  assert.equal(url.origin + url.pathname, 'https://graph.facebook.com/v27.0/WABA1/message_templates');
  assert.equal(url.searchParams.get('fields'), 'name,status,category,language,components');
  assert.equal(new Headers(chamadas[0]!.init.headers).get('authorization'), 'Bearer token-de-teste');
});

test('segue a paginação até o fim', async () => {
  const proxima = 'https://graph.facebook.com/v27.0/WABA1/message_templates?after=abc';
  const { promessa, chamadas } = listar((url) =>
    url === proxima ? json({ data: [LEMBRETE], paging: {} }) : json({ data: [CONFIRMACAO], paging: { next: proxima } }),
  );
  assert.deepEqual(
    (await promessa).map((t) => t.nome),
    ['visita_confirmacao', 'visita_lembrete'],
  );
  assert.equal(chamadas[1]!.url, proxima);
  assert.equal(new Headers(chamadas[1]!.init.headers).get('authorization'), 'Bearer token-de-teste');
});

test('template sem corpo de texto vem com corpo null', async () => {
  const { promessa } = listar(() =>
    json({ data: [{ ...LEMBRETE, components: [{ type: 'HEADER', format: 'IMAGE' }] }] }),
  );
  assert.equal((await promessa)[0]!.corpo, null);
});

test('erro em qualquer página rejeita a listagem inteira, sem lista parcial', async () => {
  const proxima = 'https://graph.facebook.com/v27.0/WABA1/message_templates?after=abc';
  const { promessa } = listar((url) =>
    url === proxima
      ? json({ error: { message: 'x', code: 190 } }, 401)
      : json({ data: [CONFIRMACAO], paging: { next: proxima } }),
  );
  await assert.rejects(promessa, /HTTP 401/);
});

test('resposta fora do formato rejeita a listagem', async () => {
  await assert.rejects(listar(() => json({ ok: true })).promessa, /formato/);
  await assert.rejects(listar(() => json({ data: [{ name: 'x' }] })).promessa, /formato/);
});

test('página seguinte fora da Graph API não é seguida', async () => {
  const { promessa, chamadas } = listar(() => json({ data: [], paging: { next: 'https://exemplo.com/roubo' } }));
  await assert.rejects(promessa, /paginação/);
  assert.equal(chamadas.length, 1);
});
