// Leitura dos anúncios na Marketing API, para a sincronização de AnunciosMeta (A41).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarAnuncioMeta, listarAnunciosMeta } from '../../src/index.ts';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });

const PIX = {
  id: '111',
  name: 'P1 Casal | V02 PIX de 500 reais',
  adset: { name: 'P1 Casal | V02 PIX de 500 reais | 25-33 | SP Capital', id: '21' },
  campaign: { name: 'JOY LAPA | P1 Casal | Conversas | Dez26', id: '31' },
  creative: { id: '41', body: 'Com um PIX de 500 reais você garante o seu.', call_to_action_type: 'WHATSAPP_MESSAGE' },
};
const SEM_CRIATIVO = { id: '112', name: 'Anúncio 1' };

function chamar<T>(fn: (fetch: typeof globalThis.fetch) => Promise<T>, respostas: (url: string) => Response) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  const promessa = fn(async (url, init = {}) => {
    chamadas.push({ url: String(url), init });
    return respostas(String(url));
  });
  return { promessa, chamadas };
}
const listar = (respostas: (url: string) => Response) =>
  chamar((fetch) => listarAnunciosMeta({ token: 'token-de-teste', contaId: 'act_999', fetch }), respostas);
const buscar = (respostas: (url: string) => Response) =>
  chamar((fetch) => buscarAnuncioMeta({ token: 'token-de-teste', anuncioId: '111', fetch }), respostas);

test('lista os anúncios da conta com o nome do conjunto e da campanha e o texto do criativo', async () => {
  const { promessa, chamadas } = listar(() => json({ data: [PIX, SEM_CRIATIVO] }));
  assert.deepEqual(await promessa, [
    {
      id: '111',
      nome: PIX.name,
      conjunto: PIX.adset.name,
      campanha: PIX.campaign.name,
      texto: PIX.creative.body,
      cta: 'WHATSAPP_MESSAGE',
      mensagemPronta: null,
    },
    {
      id: '112',
      nome: 'Anúncio 1',
      conjunto: null,
      campanha: null,
      texto: null,
      cta: null,
      mensagemPronta: null,
    },
  ]);
  const [{ url, init }] = chamadas as [{ url: string; init: RequestInit }];
  assert.match(url, /^https:\/\/graph\.facebook\.com\/v[\d.]+\/act_999\/ads\?/);
  assert.match(
    decodeURIComponent(url),
    /fields=id,name,adset\{name\},campaign\{name\},creative\{body,call_to_action_type,object_story_spec,asset_feed_spec\}/,
  );
  assert.equal(new Headers(init.headers).get('authorization'), 'Bearer token-de-teste');
  assert.ok(!url.includes('token-de-teste'), 'o token não vai na URL');
});

/** A configuração da conversa do anúncio, como a documentação da Meta a mostra. */
const BOAS_VINDAS = {
  type: 'VISUAL_EDITOR',
  version: 2,
  landing_screen_type: 'welcome_message',
  media_type: 'text',
  text_format: {
    customer_action_type: 'autofill_message',
    message: {
      autofill_message: { content: ' Olá! Posso ter mais informações sobre isso? ' },
      text: 'Oi! Como podemos ajudar?',
    },
  },
};
const PRONTA = 'Olá! Posso ter mais informações sobre isso?';

test('a mensagem pronta vem de page_welcome_message, onde ele estiver no criativo (A46)', async () => {
  const onde: [string, unknown][] = [
    ['na raiz da especificação', { object_story_spec: { page_welcome_message: BOAS_VINDAS } }],
    ['no anúncio de imagem', { object_story_spec: { link_data: { page_welcome_message: BOAS_VINDAS } } }],
    [
      'no de vídeo, como texto JSON',
      { object_story_spec: { video_data: { page_welcome_message: JSON.stringify(BOAS_VINDAS) } } },
    ],
    ['nas variações do criativo', { asset_feed_spec: { additional_data: { page_welcome_message: BOAS_VINDAS } } }],
  ];
  for (const [nome, creative] of onde) {
    const { promessa } = buscar(() => json({ id: '111', creative }));
    assert.equal((await promessa)?.mensagemPronta, PRONTA, nome);
  }
});

test('sem a mensagem pronta, ou num formato que não se conhece, o anúncio é lido sem ela', async () => {
  for (const valor of [
    undefined,
    null,
    'Oi! Como podemos ajudar?',
    '{quebrado',
    { text_format: { customer_action_type: 'ice_breakers', message: { text: 'Oi!', ice_breakers: [] } } },
    { text_format: { message: { autofill_message: { content: '  ' } } } },
    { text_format: { message: { autofill_message: { content: 3 } } } },
  ]) {
    const { promessa } = buscar(() =>
      json({ ...PIX, creative: { object_story_spec: { page_welcome_message: valor } } }),
    );
    const lido = await promessa;
    assert.equal(lido?.mensagemPronta, null, JSON.stringify(valor));
    assert.equal(lido?.nome, PIX.name);
  }
});

/**
 * Resposta real da Graph API v27.0, sem os identificadores da conta: anúncio de vídeo que abre um
 * formulário do WhatsApp (Flow). page_welcome_message vem como texto JSON, e traz também os formatos
 * que não estão em uso.
 */
const ANUNCIO_COM_FORMULARIO = {
  id: '111',
  name: 'Quanto você acha_V1',
  creative: {
    id: '41',
    object_story_spec: {
      page_id: '51',
      video_data: {
        title: 'Seu primeiro apê na Lapa, no seu nome',
        message: 'Apês compactos pensados para quem vai morar sozinho',
        call_to_action: { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP' } },
        page_welcome_message: JSON.stringify({
          type: 'VISUAL_EDITOR',
          version: 2,
          landing_screen_type: 'ctwa_flows',
          media_type: 'text',
          text_format: {
            customer_action_type: 'whatsapp_flow',
            message: {
              text: 'Olá! Preencha o formulário abaixo para se cadastrar.',
              automated_greeting_message_cta: { wa_flow: { cta: 'Participar agora' }, type: 'flow' },
            },
          },
          image_format: {
            customer_action_type: 'quick_replies',
            message: { quick_replies: { 0: { title: 'Gostaria de saber mais', content_type: 'text' } } },
          },
          user_edit: false,
        }),
      },
    },
  },
};

test('anúncio que abre formulário não tem mensagem pronta, e é lido normalmente (resposta real da Meta)', async () => {
  const lido = await buscar(() => json(ANUNCIO_COM_FORMULARIO)).promessa;
  assert.equal(lido?.nome, 'Quanto você acha_V1');
  assert.equal(lido?.mensagemPronta, null);
});

test('o id da conta vale com ou sem o prefixo act_', async () => {
  const { promessa, chamadas } = chamar(
    (fetch) => listarAnunciosMeta({ token: 't', contaId: '999', fetch }),
    () => json({ data: [] }),
  );
  await promessa;
  assert.match(chamadas[0]!.url, /\/act_999\/ads\?/);
});

test('segue a paginação dentro da Graph API e recusa a que aponta para fora', async () => {
  const proxima = 'https://graph.facebook.com/v25.0/act_999/ads?after=abc';
  const { promessa, chamadas } = listar((url) =>
    url.includes('after=abc') ? json({ data: [SEM_CRIATIVO] }) : json({ data: [PIX], paging: { next: proxima } }),
  );
  assert.deepEqual(
    (await promessa).map((a) => a.id),
    ['111', '112'],
  );
  assert.equal(chamadas.length, 2);
  await assert.rejects(
    listar(() => json({ data: [PIX], paging: { next: 'https://exemplo.com/roubo' } })).promessa,
    /fora da Graph API/,
  );
});

test('listagem recusada ou fora do formato lança, para a tabela ficar como estava', async () => {
  await assert.rejects(listar(() => json({ error: { message: 'x' } }, 500)).promessa, /HTTP 500/);
  await assert.rejects(listar(() => json({ nada: true })).promessa, /fora do formato/);
  await assert.rejects(listar(() => json({ data: [{ name: 'sem id' }] })).promessa, /fora do formato/);
});

test('busca um anúncio pelo id', async () => {
  const { promessa, chamadas } = buscar(() => json(PIX));
  assert.equal((await promessa)?.campanha, PIX.campaign.name);
  assert.match(chamadas[0]!.url, /\/111\?fields=/);
});

test('id que a Meta não reconhece como anúncio devolve nulo, e outro erro lança', async () => {
  const naoExiste = { error: { message: 'Unsupported get request.', type: 'GraphMethodException', code: 100 } };
  assert.equal(await buscar(() => json(naoExiste, 400)).promessa, null);
  assert.equal(await buscar(() => json({ error: { code: 803 } }, 404)).promessa, null);
  await assert.rejects(buscar(() => json({ error: { code: 190 } }, 401)).promessa, /HTTP 401/);
  await assert.rejects(buscar(() => json({ error: { code: 4 } }, 400)).promessa, /HTTP 400/);
  await assert.rejects(buscar(() => json({ error: { code: 2 } }, 500)).promessa, /HTTP 500/);
});
