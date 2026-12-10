// Envio de um evento à Conversions API (A42, A43, A44). Um evento por requisição: a Meta recusa a
// requisição inteira quando um evento dela é inválido.
// - De mensagens: o formato que a Meta aceitou no teste com um clique real, com a origem
//   business_messaging, o canal whatsapp, o ID da WABA e o ctwa_clid.
// - Offline: a origem physical_store, que a documentação pede para evento offline, e o telefone do
//   lead em SHA-256. A Meta aceitou os três nomes nesse formato, no mesmo conjunto de dados.
import { createHash } from 'node:crypto';
import type { EnvioEventosMeta, EventoMetaParaEnvio, ResultadoEnvioEventoMeta } from '@thrust/domain';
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
                ...origemEIdentificacao(evento),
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

/** A Meta pede o telefone só com dígitos, com o código do país e sem zeros à esquerda, antes do hash. */
function telefoneEmHash(telefone: string): string {
  const digitos = telefone.replace(/\D/g, '').replace(/^0+/, '');
  return createHash('sha256').update(digitos).digest('hex');
}

function origemEIdentificacao(evento: EventoMetaParaEnvio): Record<string, unknown> {
  if (evento.destino === 'offline') {
    return { action_source: 'physical_store', user_data: { ph: [telefoneEmHash(evento.telefone)] } };
  }
  return {
    action_source: 'business_messaging',
    messaging_channel: 'whatsapp',
    user_data: { whatsapp_business_account_id: evento.wabaId, ctwa_clid: evento.ctwaClid },
  };
}
