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
    },
    { id: '112', nome: 'Anúncio 1', conjunto: null, campanha: null, texto: null, cta: null },
  ]);
  const [{ url, init }] = chamadas as [{ url: string; init: RequestInit }];
  assert.match(url, /^https:\/\/graph\.facebook\.com\/v[\d.]+\/act_999\/ads\?/);
  assert.match(
    decodeURIComponent(url),
    /fields=id,name,adset\{name\},campaign\{name\},creative\{body,call_to_action_type\}/,
  );
  assert.equal(new Headers(init.headers).get('authorization'), 'Bearer token-de-teste');
  assert.ok(!url.includes('token-de-teste'), 'o token não vai na URL');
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
