import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarArmazenamentoSpaces } from '../../src/spaces.ts';

const CONFIG = { endpoint: 'https://nyc3.digitaloceanspaces.com', bucket: 'midias', chave: 'AKIA', segredo: 'segredo' };

function comFetch(resposta: (pedido: Request) => Response) {
  const pedidos: Request[] = [];
  const armazenamento = criarArmazenamentoSpaces({
    ...CONFIG,
    fetch: async (entrada, init) => {
      const pedido = new Request(entrada, init);
      pedidos.push(pedido);
      return resposta(pedido);
    },
  });
  return { armazenamento, pedidos };
}

test('gravar faz um PUT assinado no bucket, privado, com o tipo do arquivo', async () => {
  const { armazenamento, pedidos } = comFetch(() => new Response('', { status: 200 }));
  await armazenamento.gravar('recebidas/c/m.ogg', new Uint8Array([1, 2, 3]), 'audio/ogg');
  const [p] = pedidos;
  assert.equal(p!.method, 'PUT');
  assert.equal(p!.url, 'https://midias.nyc3.digitaloceanspaces.com/recebidas/c/m.ogg');
  assert.equal(p!.headers.get('content-type'), 'audio/ogg');
  assert.equal(p!.headers.get('x-amz-acl'), 'private');
  assert.match(p!.headers.get('authorization') ?? '', /^AWS4-HMAC-SHA256 Credential=AKIA\//);
  assert.deepEqual([...new Uint8Array(await p!.arrayBuffer())], [1, 2, 3]);
});

test('ler devolve os bytes do arquivo, e erro do Spaces lança', async () => {
  const ok = comFetch(() => new Response(new Uint8Array([9, 8])));
  assert.deepEqual([...(await ok.armazenamento.ler('recebidas/c/m.ogg'))], [9, 8]);
  assert.equal(ok.pedidos[0]!.method, 'GET');
  const falha = comFetch(() => new Response('', { status: 403 }));
  await assert.rejects(falha.armazenamento.ler('x'), /403/);
  await assert.rejects(falha.armazenamento.gravar('x', new Uint8Array([1]), null), /403/);
});

test('a URL assinada dá leitura por tempo limitado, sem cabeçalho de autorização', async () => {
  const { armazenamento } = comFetch(() => new Response());
  const url = new URL(await armazenamento.urlAssinada('produtos/planta.jpg', 600));
  assert.equal(url.origin + url.pathname, 'https://midias.nyc3.digitaloceanspaces.com/produtos/planta.jpg');
  assert.equal(url.searchParams.get('X-Amz-Expires'), '600');
  assert.ok(url.searchParams.get('X-Amz-Signature'));
});

test('com prefixo, o arquivo fica sob ele, e a chave de quem chama não muda', async () => {
  const pedidos: Request[] = [];
  const armazenamento = criarArmazenamentoSpaces({
    ...CONFIG,
    prefixo: 'preview/',
    fetch: async (entrada, init) => {
      const pedido = new Request(entrada, init);
      pedidos.push(pedido);
      return new Response(new Uint8Array([7]));
    },
  });
  await armazenamento.gravar('recebidas/c/m.ogg', new Uint8Array([1]), 'audio/ogg');
  await armazenamento.ler('recebidas/c/m.ogg');
  assert.deepEqual(
    pedidos.map((p) => p.url),
    [
      'https://midias.nyc3.digitaloceanspaces.com/preview/recebidas/c/m.ogg',
      'https://midias.nyc3.digitaloceanspaces.com/preview/recebidas/c/m.ogg',
    ],
  );
  const url = new URL(await armazenamento.urlAssinada('produtos/planta.jpg', 600));
  assert.equal(url.origin + url.pathname, 'https://midias.nyc3.digitaloceanspaces.com/preview/produtos/planta.jpg');
});
