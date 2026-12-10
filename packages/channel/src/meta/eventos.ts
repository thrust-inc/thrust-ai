// Envio de um evento de mensagens à Conversions API (A42, A43). Um evento por requisição: a Meta
// recusa a requisição inteira quando um evento dela é inválido. O formato é o que ela aceitou no
// teste com um clique real: origem business_messaging, canal whatsapp, o ID da WABA e o ctwa_clid.
import type { EnvioEventosMeta, ResultadoEnvioEventoMeta } from '@thrust/domain';
import { TIMEOUT_ENVIO_MS, VERSAO_GRAPH_API } from '../whatsapp/canal.ts';

export type OpcoesEnvioEventosMeta = {
  /** Token do system user, com a permissão whatsapp_business_manage_events. */
  token: string;
  /** Código da aba "Testar eventos" do conjunto de dados: o evento não conta para as campanhas. */
  testEventCode?: string | null;
  versao?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

export function criarEnvioEventosMeta(opcoes: OpcoesEnvioEventosMeta): EnvioEventosMeta {
  if (!opcoes.token) throw new Error('token de acesso da Meta não definido');
  const buscar = opcoes.fetch ?? fetch;
  const base = `${opcoes.baseUrl ?? 'https://graph.facebook.com'}/${opcoes.versao ?? VERSAO_GRAPH_API}`;

  return {
    async enviar(evento): Promise<ResultadoEnvioEventoMeta> {
      let resposta: Response;
      try {
        resposta = await buscar(`${base}/${encodeURIComponent(evento.datasetId)}/events`, {
          method: 'POST',
          headers: { authorization: `Bearer ${opcoes.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            ...(opcoes.testEventCode ? { test_event_code: opcoes.testEventCode } : {}),
            data: [
              {
                event_name: evento.eventName,
                event_time: Math.floor(evento.eventTime.getTime() / 1000),
                action_source: 'business_messaging',
                messaging_channel: 'whatsapp',
                user_data: { whatsapp_business_account_id: evento.wabaId, ctwa_clid: evento.ctwaClid },
              },
            ],
          }),
          signal: AbortSignal.timeout(opcoes.timeoutMs ?? TIMEOUT_ENVIO_MS),
        });
      } catch (erro) {
        // No prazo estourado a requisição pode ter chegado. A conexão que não abriu não chegou.
        const prazo = erro instanceof Error && (erro.name === 'TimeoutError' || erro.name === 'AbortError');
        return prazo ? { status: 'incerto' } : { status: 'passageiro', resposta: null };
      }
      const corpo: unknown = await resposta.json().catch(() => null);
      if (resposta.ok) return { status: 'enviado', resposta: corpo };
      const transitorio = (corpo as { error?: { is_transient?: unknown } } | null)?.error?.is_transient === true;
      const passageiro = transitorio || resposta.status >= 500 || resposta.status === 429;
      return { status: passageiro ? 'passageiro' : 'recusado', resposta: corpo };
    },
  };
}
