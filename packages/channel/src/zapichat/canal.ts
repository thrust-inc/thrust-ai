// Adaptador do Zapichat (API de parceiros, guia 1.16): canal provisório do WhatsApp, enquanto a
// Thrust não tem credenciais próprias na Meta. O Zapichat guarda o token da WABA; aqui só há a
// chave de API da plataforma e o id do canal.
import type { Destino, EnvioMidia, ResultadoEnvio } from '@thrust/domain';
import type { Canal } from '../canal.ts';
import { lerEventosWhatsapp } from '../whatsapp/leitura.ts';
import { classificarErroZapichat, lerErroZapichat } from './erros.ts';
import { lerEventosZapichat } from './leitura.ts';

/** Sem resposta nesse tempo, o envio é repetido com a mesma chave. Menor que a lease da mensagem (60 s). */
export const TIMEOUT_ZAPICHAT_MS = 20_000;

export type OpcoesZapichat = {
  /** Chave de API da plataforma (`zpk_…`). */
  apiKey: string;
  /** Canal do número no Zapichat. Vai em toda chamada e vem em todo webhook. */
  channelId: string;
  /** Endereço da API, sem o `/v1`. Fica em configuração: o Zapichat avisa que o host vai mudar. */
  baseUrl: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
  /** Recusas de envio, com o code e o request_id que o suporte do Zapichat pede. */
  registrar?: (linha: string) => void;
};

const TIPO_MIDIA: Record<EnvioMidia['tipo'], string> = {
  audio: 'audio',
  imagem: 'image',
  video: 'video',
  documento: 'document',
};

export function criarCanalZapichat(opcoes: OpcoesZapichat): Canal {
  for (const campo of ['apiKey', 'channelId', 'baseUrl'] as const) {
    if (!opcoes[campo]) throw new Error(`Zapichat: ${campo} não definido`);
  }
  const buscar = opcoes.fetch ?? fetch;
  const base = opcoes.baseUrl.replace(/\/+$/, '');
  const timeoutMs = opcoes.timeoutMs ?? TIMEOUT_ZAPICHAT_MS;
  const registrar = opcoes.registrar ?? ((linha: string) => console.warn(linha));
  const autorizacao = { authorization: `Bearer ${opcoes.apiKey}` };

  async function enviar(
    envio: { mensagemId: string; destino: Destino },
    conteudo: Record<string, unknown>,
  ): Promise<ResultadoEnvio> {
    // O Zapichat só envia para telefone. Devolve falhou em vez de lançar: exceção viraria incerta.
    if (!envio.destino.telefone) return { status: 'falhou', codigoErro: 'zapichat_sem_telefone' };
    let resposta: Response;
    try {
      resposta = await buscar(`${base}/v1/messages`, {
        method: 'POST',
        headers: {
          ...autorizacao,
          'content-type': 'application/json',
          // O id da linha em Mensagens: a repetição recebe a resposta original, sem duplicar.
          'idempotency-key': envio.mensagemId,
        },
        body: JSON.stringify({ channel_id: opcoes.channelId, to: envio.destino.telefone, ...conteudo }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      // Timeout ou conexão caída. Com a chave de idempotência, repetir é seguro.
      return { status: 'repetir', codigoErro: 'zapichat_sem_resposta', esperaMinimaMs: 0 };
    }
    const corpo: unknown = await resposta.json().catch(() => null);
    if (!resposta.ok) {
      const { code, requestId } = lerErroZapichat(corpo);
      const resultado = classificarErroZapichat(resposta.status, code, resposta.headers.get('retry-after'));
      if (resultado.status === 'falhou') {
        registrar(
          `zapichat: envio recusado mensagem=${envio.mensagemId} http=${resposta.status} code=${code ?? '-'} request_id=${requestId ?? '-'}`,
        );
      }
      return resultado;
    }
    const waMessageId = (corpo as { provider_message_id?: unknown } | null)?.provider_message_id;
    // Sem o wamid não há como casar o status. A repetição devolve a mesma resposta ou a completa.
    return typeof waMessageId === 'string' && waMessageId
      ? { status: 'enviada', waMessageId }
      : { status: 'repetir', codigoErro: 'zapichat_sem_wamid', esperaMinimaMs: 0 };
  }

  return {
    // O webhook direto da Meta também é lido: na virada para a Cloud API, os dois caminhos
    // entregam ao mesmo tempo, e o waMessageId único descarta o duplicado.
    lerEventos: (payload) => [...lerEventosWhatsapp(payload), ...lerEventosZapichat(payload, opcoes.channelId)],

    enviarTexto: (envio) => enviar(envio, { type: 'text', text: { body: envio.texto } }),

    enviarMidia: (envio) =>
      enviar(envio, {
        type: TIPO_MIDIA[envio.tipo],
        media: {
          url: envio.link,
          ...(envio.legenda ? { caption: envio.legenda } : {}),
          ...(envio.nomeArquivo ? { filename: envio.nomeArquivo } : {}),
        },
      }),

    enviarTemplate: (envio) =>
      enviar(envio, {
        type: 'template',
        template: {
          name: envio.nome,
          language: envio.idioma,
          components: [
            {
              type: 'body',
              parameters: Object.entries(envio.parametros).map(([nome, valor]) => ({
                type: 'text',
                parameter_name: nome,
                text: valor,
              })),
            },
          ],
        },
      }),

    // O Zapichat não tem rota para "digitando" nem para marcar como lida.
    async digitando() {},

    // O token da Meta fica com o Zapichat, então o download passa pelo proxy dele.
    async baixarMidia(alvo) {
      const resposta = await buscar(
        `${base}/v1/media/${encodeURIComponent(alvo.waMediaId)}?channel_id=${encodeURIComponent(opcoes.channelId)}`,
        { headers: autorizacao, signal: AbortSignal.timeout(timeoutMs) },
      );
      if (!resposta.ok) {
        const { code } = lerErroZapichat(await resposta.json().catch(() => null));
        throw new Error(
          `download da mídia ${alvo.waMediaId} recusado pelo Zapichat: HTTP ${resposta.status} ${code ?? ''}`.trim(),
        );
      }
      return { bytes: new Uint8Array(await resposta.arrayBuffer()), mime: resposta.headers.get('content-type') };
    },
  };
}
