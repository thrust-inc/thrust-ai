// Templates do canal pelo Zapichat, que os lê direto da Meta e repassa os mesmos campos. A
// sincronização da tabela Templates parte desta lista, então ela sai inteira ou não sai.
import type { TemplateDaMeta } from '@thrust/domain';
import { lerTemplate } from '../whatsapp/templates.ts';
import { TIMEOUT_ZAPICHAT_MS } from './canal.ts';
import { lerErroZapichat } from './erros.ts';

export type OpcoesListarTemplatesZapichat = {
  /** Chave de API da plataforma, com o escopo templates:manage. */
  apiKey: string;
  channelId: string;
  baseUrl: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

/** O máximo que a rota aceita. A conta tem poucos templates, e a rota não pagina. */
const LIMITE = 200;

export async function listarTemplatesZapichat(opcoes: OpcoesListarTemplatesZapichat): Promise<TemplateDaMeta[]> {
  const buscar = opcoes.fetch ?? fetch;
  const base = opcoes.baseUrl.replace(/\/+$/, '');
  const resposta = await buscar(
    `${base}/v1/channels/${encodeURIComponent(opcoes.channelId)}/templates?limit=${LIMITE}`,
    {
      headers: { authorization: `Bearer ${opcoes.apiKey}` },
      signal: AbortSignal.timeout(opcoes.timeoutMs ?? TIMEOUT_ZAPICHAT_MS),
    },
  );
  const corpo = (await resposta.json().catch(() => null)) as { data?: unknown } | null;
  if (!resposta.ok) {
    const { code } = lerErroZapichat(corpo);
    throw new Error(`listagem de templates recusada pelo Zapichat: HTTP ${resposta.status} ${code ?? ''}`.trim());
  }
  if (!Array.isArray(corpo?.data)) throw new Error('listagem de templates: resposta fora do formato');
  return corpo.data.map(lerTemplate);
}
