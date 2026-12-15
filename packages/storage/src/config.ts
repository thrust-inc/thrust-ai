import type { ConfigSpaces } from './spaces.ts';

/**
 * Configuração do Spaces pelas variáveis SPACES_*. Sem a chave e o segredo, devolve null: quem chama
 * fica sem storage. Com um dos dois, o conjunto precisa estar completo: o endpoint e o bucket já
 * vêm no spec do app.
 */
export function lerConfigSpaces(env: NodeJS.ProcessEnv): ConfigSpaces | null {
  if (!env.SPACES_KEY && !env.SPACES_SECRET) return null;
  const variaveis = {
    SPACES_ENDPOINT: env.SPACES_ENDPOINT,
    SPACES_BUCKET: env.SPACES_BUCKET,
    SPACES_KEY: env.SPACES_KEY,
    SPACES_SECRET: env.SPACES_SECRET,
  };
  const faltam = Object.entries(variaveis)
    .filter(([, valor]) => !valor)
    .map(([nome]) => nome);
  if (faltam.length > 0) throw new Error(`configuração do Spaces incompleta: falta ${faltam.join(', ')}`);
  const prefixo = lerPrefixo(env.SPACES_PREFIXO);
  return {
    endpoint: lerEndpointSpaces(variaveis.SPACES_ENDPOINT!, variaveis.SPACES_BUCKET!),
    bucket: variaveis.SPACES_BUCKET!,
    chave: variaveis.SPACES_KEY!,
    segredo: variaveis.SPACES_SECRET!,
    ...(prefixo ? { prefixo } : {}),
  };
}

/**
 * Pasta do bucket para os arquivos deste app. O preview usa o bucket da produção, e o prefixo
 * mantém os arquivos dele separados. Vazio, os arquivos ficam na raiz, como na produção.
 */
function lerPrefixo(valor: string | undefined): string | null {
  if (!valor) return null;
  const pasta = valor.replace(/^\/+|\/+$/g, '');
  if (!pasta) throw new Error('SPACES_PREFIXO não pode ser só barras: deixe vazio para usar a raiz do bucket');
  return `${pasta}/`;
}

/**
 * O endpoint é o da região, sem o bucket: o storage monta o endereço do arquivo com o bucket na
 * frente. Com o bucket já no endpoint, todo arquivo iria para um endereço que não existe, e o erro
 * só apareceria na primeira mídia de um lead.
 */
function lerEndpointSpaces(endpoint: string, bucket: string): string {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('SPACES_ENDPOINT não é um endereço válido');
  }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SPACES_ENDPOINT tem de ser o endereço https da região, sem caminho');
  }
  if (url.host.startsWith(`${bucket}.`)) {
    const regiao = url.host.slice(bucket.length + 1);
    throw new Error(
      `SPACES_ENDPOINT tem de ser o endereço da região, sem o bucket: use https://${regiao}, o bucket vai em SPACES_BUCKET`,
    );
  }
  return url.origin;
}
