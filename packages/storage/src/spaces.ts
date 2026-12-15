// Storage de mídia no Spaces da DigitalOcean, pela API compatível com S3. Os arquivos são privados:
// quem precisa ler de fora (a Meta, ao enviar uma mídia do produto) recebe uma URL assinada.
import { AwsClient } from 'aws4fetch';

/** O mesmo formato que a entrada do agente espera do storage. */
export type Armazenamento = {
  gravar(chave: string, bytes: Uint8Array, mime: string | null): Promise<void>;
  ler(chave: string): Promise<Uint8Array>;
};

export type ConfigSpaces = {
  /** Por exemplo, https://nyc3.digitaloceanspaces.com. */
  endpoint: string;
  bucket: string;
  chave: string;
  segredo: string;
  /** Pasta do bucket onde ficam os arquivos (ex.: preview/). A chave de quem chama não a inclui. */
  prefixo?: string;
  fetch?: typeof fetch;
};

export type ArmazenamentoSpaces = Armazenamento & {
  /** URL de leitura do arquivo, válida pelos segundos pedidos. */
  urlAssinada(chave: string, segundos: number): Promise<string>;
};

export function criarArmazenamentoSpaces(config: ConfigSpaces): ArmazenamentoSpaces {
  const host = new URL(config.endpoint).host;
  const cliente = new AwsClient({
    accessKeyId: config.chave,
    secretAccessKey: config.segredo,
    service: 's3',
    region: host.split('.')[0],
  });
  const buscar = config.fetch ?? fetch;
  const prefixo = config.prefixo ?? '';
  const url = (chave: string) =>
    `https://${config.bucket}.${host}/${(prefixo + chave).split('/').map(encodeURIComponent).join('/')}`;

  return {
    async gravar(chave, bytes, mime) {
      const pedido = await cliente.sign(url(chave), {
        method: 'PUT',
        headers: { 'content-type': mime ?? 'application/octet-stream', 'x-amz-acl': 'private' },
        // Os tipos do navegador, que o painel usa, só aceitam no corpo o Uint8Array sobre um ArrayBuffer.
        body: bytes as Uint8Array<ArrayBuffer>,
      });
      const resposta = await buscar(pedido);
      if (!resposta.ok) throw new Error(`Spaces recusou gravar ${chave}: HTTP ${resposta.status}`);
    },

    async ler(chave) {
      const resposta = await buscar(await cliente.sign(url(chave), { method: 'GET' }));
      if (!resposta.ok) throw new Error(`Spaces recusou ler ${chave}: HTTP ${resposta.status}`);
      return new Uint8Array(await resposta.arrayBuffer());
    },

    async urlAssinada(chave, segundos) {
      const pedido = await cliente.sign(`${url(chave)}?X-Amz-Expires=${segundos}`, {
        method: 'GET',
        aws: { signQuery: true },
      });
      return pedido.url;
    },
  };
}

/** Sem o Spaces configurado, a mídia não tem onde ficar: a leitura falha e o lead recebe o fallback. */
export const armazenamentoDesligado: Armazenamento = {
  async gravar() {
    throw new Error('Spaces não configurado');
  },
  async ler() {
    throw new Error('Spaces não configurado');
  },
};
