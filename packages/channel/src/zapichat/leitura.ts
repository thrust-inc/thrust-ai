// Leitura do webhook do Zapichat. Cada entrega é um envelope `{ event, channel_id, data }`, e
// `data.message` e `data.status` são os objetos crus da Meta. O envelope é desfeito e o conteúdo
// vai para o leitor da Cloud API: a leitura por tipo de mensagem é uma só.
import type { EventoCanal } from '@thrust/domain';
import { lerEventosWhatsapp } from '../whatsapp/leitura.ts';

type Objeto = Record<string, unknown>;

const objeto = (v: unknown): Objeto | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Objeto) : null;
const texto = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

/** Eventos de canal que viram alerta: o número caiu ou a Meta sinalizou um problema no envio. */
const EVENTOS_DE_PROBLEMA: Record<string, string> = {
  'channel.disconnected': 'disconnected',
  'channel.attention': 'attention',
};

/** Payload que não é envelope do Zapichat, ou é de outro canal, devolve []. */
export function lerEventosZapichat(payload: unknown, channelId: string): EventoCanal[] {
  const raiz = objeto(payload);
  const evento = texto(raiz?.event);
  const dados = objeto(raiz?.data);
  if (!raiz || !evento || !dados || raiz.channel_id !== channelId) return [];

  if (evento === 'message.received') {
    // Mensagem que o dono do número enviou pelo celular: não é do lead, e respondê-la seria o
    // agente falando com ele mesmo.
    if (dados.echo === true || dados.direction === 'outbound') return [];
    return lerDaMeta(dados, { contacts: dados.contacts, messages: [dados.message] });
  }
  if (evento === 'message.status') return lerDaMeta(dados, { statuses: [dados.status] });

  const problema = EVENTOS_DE_PROBLEMA[evento];
  const phoneNumberId = texto(dados.phone_number_id);
  if (problema && phoneNumberId) {
    const motivo = texto(dados.reason);
    return [
      {
        tipo: 'erro',
        phoneNumberId,
        codigo: `zapichat_${problema}${motivo ? `_${motivo}` : ''}`,
        detalhe: texto(dados.detail),
      },
    ];
  }
  // channel.connected, channel.quality_changed, template.status_changed e o que surgir depois.
  return [];
}

/** Remonta o payload do webhook da Meta em volta do objeto cru e usa o leitor da Cloud API. */
function lerDaMeta(dados: Objeto, conteudo: Objeto): EventoCanal[] {
  return lerEventosWhatsapp({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { metadata: dados.metadata, ...conteudo } }] }],
  });
}
