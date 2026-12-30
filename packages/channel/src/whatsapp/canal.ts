// Adaptador da WhatsApp Cloud API: lê o webhook da Meta e envia pela Graph API.
import type { Destino, EnvioMidia, ResultadoEnvio } from '@thrust/domain';
import type { Canal } from '../canal.ts';
import { classificarErro } from './erros.ts';
import { lerEventosWhatsapp } from './leitura.ts';

export const VERSAO_GRAPH_API = 'v27.0';
/** Sem resposta nesse tempo, o envio fica incerto. Menor que a lease da mensagem (60 s). */
export const TIMEOUT_ENVIO_MS = 20_000;

export type OpcoesWhatsapp = {
  /** Token de acesso do system user, com permissão de mensagens. */
  token: string;
  versao?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

/** O botão que abre a lista de opções, no WhatsApp. Até 20 caracteres. */
export const ROTULO_DA_LISTA = 'Ver opções';

const TIPO_MIDIA: Record<EnvioMidia['tipo'], string> = {
  audio: 'audio',
  imagem: 'image',
  video: 'video',
  documento: 'document',
};

export function criarCanalWhatsapp(opcoes: OpcoesWhatsapp): Canal {
  if (!opcoes.token) throw new Error('token de acesso da Meta não definido');
  const buscar = opcoes.fetch ?? fetch;
  const base = `${opcoes.baseUrl ?? 'https://graph.facebook.com'}/${opcoes.versao ?? VERSAO_GRAPH_API}`;
  const timeoutMs = opcoes.timeoutMs ?? TIMEOUT_ENVIO_MS;

  const postar = (phoneNumberId: string, corpo: Record<string, unknown>) =>
    buscar(`${base}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { authorization: `Bearer ${opcoes.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(timeoutMs),
    });

  async function enviar(
    envio: { mensagemId: string; phoneNumberId: string; destino: Destino },
    conteudo: Record<string, unknown>,
  ): Promise<ResultadoEnvio> {
    let resposta: Response;
    try {
      resposta = await postar(envio.phoneNumberId, {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        ...destinatario(envio.destino),
        ...conteudo,
        // Volta nos status, para casar o envio sem resposta com a mensagem.
        biz_opaque_callback_data: envio.mensagemId,
      });
    } catch {
      return { status: 'incerta' }; // timeout ou conexão caída: não dá para saber se saiu
    }
    const corpo: unknown = await resposta.json().catch(() => null);
    if (!resposta.ok) return classificarErro(resposta.status, corpo);
    const waMessageId = (corpo as { messages?: { id?: unknown }[] } | null)?.messages?.[0]?.id;
    return typeof waMessageId === 'string' && waMessageId ? { status: 'enviada', waMessageId } : { status: 'incerta' };
  }

  return {
    lerEventos: lerEventosWhatsapp,

    enviarTexto: (envio) => enviar(envio, { type: 'text', text: { body: envio.texto } }),

    enviarMidia(envio) {
      const tipo = TIPO_MIDIA[envio.tipo];
      const midia = {
        link: envio.link,
        ...(envio.legenda ? { caption: envio.legenda } : {}),
        ...(envio.nomeArquivo ? { filename: envio.nomeArquivo } : {}),
      };
      return enviar(envio, { type: tipo, [tipo]: midia });
    },

    // Até 3 botões de resposta, ou uma lista: o corpo é o texto, e cada opção leva o id e o rótulo.
    enviarInterativa: (envio) =>
      enviar(envio, {
        type: 'interactive',
        interactive:
          envio.formato === 'botoes'
            ? {
                type: 'button',
                body: { text: envio.texto },
                action: {
                  buttons: envio.itens.map((i) => ({ type: 'reply', reply: { id: i.id, title: i.rotulo } })),
                },
              }
            : {
                type: 'list',
                body: { text: envio.texto },
                action: {
                  button: ROTULO_DA_LISTA,
                  sections: [{ rows: envio.itens.map((i) => ({ id: i.id, title: i.rotulo })) }],
                },
              },
      }),

    enviarTemplate: (envio) =>
      enviar(envio, {
        type: 'template',
        template: {
          name: envio.nome,
          language: { code: envio.idioma },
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

    async digitando(alvo) {
      const resposta = await postar(alvo.phoneNumberId, {
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: alvo.waMessageId,
        typing_indicator: { type: 'text' },
      });
      if (!resposta.ok) throw new Error(`indicador de digitação recusado: HTTP ${resposta.status}`);
    },

    // A Meta entrega a mídia em dois passos: a URL pelo id, que vale 5 minutos, e o arquivo pela URL.
    async baixarMidia(alvo) {
      const cabecalhos = { authorization: `Bearer ${opcoes.token}` };
      const meta = await buscar(`${base}/${alvo.waMediaId}`, {
        headers: cabecalhos,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const dados = (await meta.json().catch(() => null)) as { url?: unknown; mime_type?: unknown } | null;
      if (!meta.ok || typeof dados?.url !== 'string') {
        throw new Error(`a Meta não devolveu a URL da mídia ${alvo.waMediaId}: HTTP ${meta.status}`);
      }
      const arquivo = await buscar(dados.url, { headers: cabecalhos, signal: AbortSignal.timeout(timeoutMs) });
      if (!arquivo.ok) throw new Error(`download da mídia ${alvo.waMediaId} recusado: HTTP ${arquivo.status}`);
      return {
        bytes: new Uint8Array(await arquivo.arrayBuffer()),
        mime: typeof dados.mime_type === 'string' ? dados.mime_type : arquivo.headers.get('content-type'),
      };
    },
  };
}

/** Sem telefone (lead com nome de usuário), o envio vai para o BSUID. */
function destinatario(destino: Destino): Record<string, string> {
  if (destino.telefone) return { to: destino.telefone };
  if (destino.bsuid) return { recipient: destino.bsuid };
  throw new Error('envio sem telefone nem BSUID');
}
