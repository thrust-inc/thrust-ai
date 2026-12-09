// Templates da conta (WABA) como a Meta os tem hoje: nome, status de aprovação, categoria e texto.
// A sincronização da tabela Templates parte desta lista, então ela sai inteira ou não sai.
import type { TemplateDaMeta } from '@thrust/domain';
import { TIMEOUT_ENVIO_MS, VERSAO_GRAPH_API } from './canal.ts';

export type OpcoesListarTemplates = {
  /** Token do system user, com a permissão whatsapp_business_management. */
  token: string;
  wabaId: string;
  versao?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

const CAMPOS = 'name,status,category,language,components';
/** Trava contra uma paginação que não termina. */
const PAGINAS_MAXIMAS = 50;
const texto = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

export async function listarTemplatesWhatsapp(opcoes: OpcoesListarTemplates): Promise<TemplateDaMeta[]> {
  const buscar = opcoes.fetch ?? fetch;
  const origem = opcoes.baseUrl ?? 'https://graph.facebook.com';
  const templates: TemplateDaMeta[] = [];
  let url: string | null =
    `${origem}/${opcoes.versao ?? VERSAO_GRAPH_API}/${opcoes.wabaId}/message_templates?fields=${CAMPOS}&limit=100`;

  for (let pagina = 0; url; pagina++) {
    if (pagina >= PAGINAS_MAXIMAS) throw new Error('listagem de templates: paginação sem fim');
    const resposta = await buscar(url, {
      headers: { authorization: `Bearer ${opcoes.token}` },
      signal: AbortSignal.timeout(opcoes.timeoutMs ?? TIMEOUT_ENVIO_MS),
    });
    if (!resposta.ok) throw new Error(`listagem de templates recusada: HTTP ${resposta.status}`);
    const corpo = (await resposta.json().catch(() => null)) as { data?: unknown; paging?: { next?: unknown } } | null;
    if (!Array.isArray(corpo?.data)) throw new Error('listagem de templates: resposta fora do formato');
    for (const item of corpo.data) templates.push(lerTemplate(item));

    const proxima = corpo.paging?.next;
    // O token vai no cabeçalho: a página seguinte só é seguida dentro da própria Graph API.
    if (texto(proxima) && !proxima.startsWith(`${origem}/`)) {
      throw new Error('listagem de templates: paginação aponta para fora da Graph API');
    }
    url = texto(proxima) ? proxima : null;
  }
  return templates;
}

/** Um item da listagem, com os campos como a Meta os manda. */
export function lerTemplate(item: unknown): TemplateDaMeta {
  const t = (item ?? {}) as Record<string, unknown>;
  if (!texto(t.name) || !texto(t.language) || !texto(t.status) || !texto(t.category)) {
    throw new Error('listagem de templates: template fora do formato');
  }
  const componentes = Array.isArray(t.components) ? (t.components as Record<string, unknown>[]) : [];
  const corpo = componentes.find((c) => c?.type === 'BODY')?.text;
  return {
    nome: t.name,
    idioma: t.language,
    categoria: t.category,
    status: t.status,
    corpo: texto(corpo) ? corpo : null,
  };
}
