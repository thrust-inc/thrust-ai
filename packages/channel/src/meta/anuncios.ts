// Anúncios na Marketing API (A41): a lista da conta e a busca de um anúncio pelo id, que é o
// source_id do referral. Cada anúncio vem com o nome do conjunto e da campanha, de onde o DOMAIN
// tira o produto e a persona, e com o texto do criativo.
import type { AnuncioDaMeta } from '@thrust/domain';
import { TIMEOUT_ENVIO_MS, VERSAO_GRAPH_API } from '../whatsapp/canal.ts';

type Opcoes = {
  /** Token do system user, com a permissão ads_read. */
  token: string;
  versao?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};
export type OpcoesListarAnuncios = Opcoes & {
  /** ID da conta de anúncios, com ou sem o prefixo act_. */ contaId: string;
};
export type OpcoesBuscarAnuncio = Opcoes & { anuncioId: string };

const CAMPOS = 'id,name,adset{name},campaign{name},creative{body,call_to_action_type}';
/** Trava contra uma paginação que não termina. */
const PAGINAS_MAXIMAS = 100;
/** Código da Graph API para objeto que não existe ou que o token não lê. */
const ERRO_OBJETO_INEXISTENTE = 100;

type Objeto = Record<string, unknown>;
const objeto = (v: unknown): Objeto | null => (typeof v === 'object' && v !== null ? (v as Objeto) : null);
const texto = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

function pedir(url: string, opcoes: Opcoes): Promise<Response> {
  return (opcoes.fetch ?? fetch)(url, {
    headers: { authorization: `Bearer ${opcoes.token}` },
    signal: AbortSignal.timeout(opcoes.timeoutMs ?? TIMEOUT_ENVIO_MS),
  });
}

function lerAnuncio(item: unknown, onde: string): AnuncioDaMeta {
  const a = objeto(item);
  const id = texto(a?.id);
  if (!id) throw new Error(`${onde}: anúncio fora do formato`);
  const criativo = objeto(a?.creative);
  return {
    id,
    nome: texto(a?.name),
    conjunto: texto(objeto(a?.adset)?.name),
    campanha: texto(objeto(a?.campaign)?.name),
    texto: texto(criativo?.body),
    cta: texto(criativo?.call_to_action_type),
  };
}

/** A lista sai inteira ou não sai: a sincronização não parte de uma lista pela metade. */
export async function listarAnunciosMeta(opcoes: OpcoesListarAnuncios): Promise<AnuncioDaMeta[]> {
  const origem = opcoes.baseUrl ?? 'https://graph.facebook.com';
  const conta = opcoes.contaId.startsWith('act_') ? opcoes.contaId : `act_${opcoes.contaId}`;
  const anuncios: AnuncioDaMeta[] = [];
  let url: string | null =
    `${origem}/${opcoes.versao ?? VERSAO_GRAPH_API}/${conta}/ads?fields=${encodeURIComponent(CAMPOS)}&limit=100`;

  for (let pagina = 0; url; pagina++) {
    if (pagina >= PAGINAS_MAXIMAS) throw new Error('listagem de anúncios: paginação sem fim');
    const resposta = await pedir(url, opcoes);
    if (!resposta.ok) throw new Error(`listagem de anúncios recusada: HTTP ${resposta.status}`);
    const corpo = (await resposta.json().catch(() => null)) as { data?: unknown; paging?: { next?: unknown } } | null;
    if (!Array.isArray(corpo?.data)) throw new Error('listagem de anúncios: resposta fora do formato');
    for (const item of corpo.data) anuncios.push(lerAnuncio(item, 'listagem de anúncios'));

    const proxima = texto(corpo.paging?.next);
    // O token vai no cabeçalho: a página seguinte só é seguida dentro da própria Graph API.
    if (proxima && !proxima.startsWith(`${origem}/`)) {
      throw new Error('listagem de anúncios: paginação aponta para fora da Graph API');
    }
    url = proxima;
  }
  return anuncios;
}

/** Nulo quando a Meta não reconhece o id como anúncio: o source_id pode ser de uma publicação. */
export async function buscarAnuncioMeta(opcoes: OpcoesBuscarAnuncio): Promise<AnuncioDaMeta | null> {
  const origem = opcoes.baseUrl ?? 'https://graph.facebook.com';
  const url = `${origem}/${opcoes.versao ?? VERSAO_GRAPH_API}/${encodeURIComponent(opcoes.anuncioId)}?fields=${encodeURIComponent(CAMPOS)}`;
  const resposta = await pedir(url, opcoes);
  const corpo = objeto(await resposta.json().catch(() => null));
  if (!resposta.ok) {
    const codigo = objeto(corpo?.error)?.code;
    if (resposta.status === 404 || (resposta.status === 400 && codigo === ERRO_OBJETO_INEXISTENTE)) return null;
    throw new Error(`busca do anúncio recusada: HTTP ${resposta.status}`);
  }
  return lerAnuncio(corpo, 'busca do anúncio');
}
