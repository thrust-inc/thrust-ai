// Leitura do webhook da WhatsApp Cloud API (campo `messages`): transforma o payload bruto, gravado
// em EventosEntrada, nos eventos que a ENTRADA conhece. Campo que o adaptador não conhece é ignorado.
import type {
  EventoCanal,
  EventoErro,
  EventoMensagem,
  EventoReacao,
  EventoStatus,
  MidiaRecebida,
  Referral,
  Remetente,
  TipoMidia,
} from '@thrust/domain';

type Objeto = Record<string, unknown>;

const objeto = (v: unknown): Objeto | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Objeto) : null;
const lista = (v: unknown): Objeto[] => (Array.isArray(v) ? v.map(objeto).filter((o) => o !== null) : []);
const texto = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export function lerEventosWhatsapp(payload: unknown): EventoCanal[] {
  const raiz = objeto(payload);
  if (raiz?.object !== 'whatsapp_business_account') return [];
  const eventos: EventoCanal[] = [];
  for (const entrada of lista(raiz.entry)) {
    for (const mudanca of lista(entrada.changes)) {
      const valor = objeto(mudanca.value);
      if (mudanca.field !== 'messages' || !valor) continue;
      const phoneNumberId = texto(objeto(valor.metadata)?.phone_number_id);
      if (!phoneNumberId) throw new Error('webhook do WhatsApp sem metadata.phone_number_id');
      const contatos = lista(valor.contacts);
      for (const m of lista(valor.messages)) {
        const evento = lerMensagem(m, contatos, phoneNumberId);
        if (evento) eventos.push(evento);
      }
      for (const s of lista(valor.statuses)) {
        const evento = lerStatus(s, phoneNumberId);
        if (evento) eventos.push(evento);
      }
      for (const e of lista(valor.errors)) eventos.push(lerErro(e, phoneNumberId));
    }
  }
  return eventos;
}

/** O timestamp da Meta vem em segundos, como texto. */
function data(v: unknown): Date | null {
  const segundos = Number(v);
  return texto(v) !== null && Number.isFinite(segundos) ? new Date(segundos * 1000) : null;
}

const MIDIAS: Record<string, TipoMidia> = {
  audio: 'audio',
  image: 'imagem',
  video: 'video',
  document: 'documento',
  sticker: 'figurinha',
};

function lerMensagem(m: Objeto, contatos: Objeto[], phoneNumberId: string): EventoMensagem | EventoReacao | null {
  // Aviso do WhatsApp sobre o lead (troca de número, por exemplo): não é mensagem dele.
  if (m.type === 'system') return null;
  const waMessageId = texto(m.id);
  const dataWhatsapp = data(m.timestamp);
  const telefone = texto(m.from);
  const bsuid = texto(m.from_user_id);
  if (!waMessageId || !dataWhatsapp || (!telefone && !bsuid)) {
    throw new Error(`mensagem do WhatsApp malformada: ${JSON.stringify(m)}`);
  }
  const de: Remetente = { telefone, bsuid, nomePerfil: nomeDoPerfil(contatos, telefone, bsuid) };
  const base = { phoneNumberId, waMessageId, dataWhatsapp, de };
  const tipo = texto(m.type) ?? '';
  const corpo = objeto(m[tipo]);

  if (tipo === 'reaction') {
    const alvoWaMessageId = texto(corpo?.message_id);
    if (!alvoWaMessageId) throw new Error(`reação sem a mensagem reagida: ${JSON.stringify(m)}`);
    return { tipo: 'reacao', ...base, alvoWaMessageId, emoji: texto(corpo?.emoji) };
  }

  const referral = lerReferral(m.referral);
  const mensagem = (campos: Pick<EventoMensagem, 'texto' | 'midia' | 'semLeitura'>): EventoMensagem => ({
    tipo: 'mensagem',
    ...base,
    ...campos,
    ...(referral ? { referral } : {}),
  });

  if (tipo === 'text') return mensagem({ texto: texto(corpo?.body) ?? '' });
  if (tipo === 'button') return mensagem({ texto: texto(corpo?.text) ?? texto(corpo?.payload) ?? '' });
  if (tipo === 'interactive') {
    const resposta = objeto(corpo?.button_reply) ?? objeto(corpo?.list_reply);
    const titulo = texto(resposta?.title);
    // O id é o que a Thrust pôs na opção ao enviar: é por ele que o clique vira resposta registrada.
    const id = texto(resposta?.id);
    return titulo
      ? mensagem({ texto: titulo, ...(id ? { opcaoId: id } : {}) })
      : mensagem({ texto: '', semLeitura: 'desconhecido' });
  }
  if (tipo === 'location') return mensagem({ texto: localizacao(corpo) });
  if (tipo === 'contacts') return mensagem({ texto: '', semLeitura: 'contato' });

  const tipoMidia = MIDIAS[tipo];
  const waMediaId = texto(corpo?.id);
  if (tipoMidia && waMediaId) {
    const midia: MidiaRecebida = { tipo: tipoMidia, waMediaId, mime: texto(corpo?.mime_type) };
    return mensagem({ texto: texto(corpo?.caption) ?? '', midia });
  }
  // `unsupported` e qualquer tipo que a Meta crie depois.
  return mensagem({ texto: '', semLeitura: 'desconhecido' });
}

/** O contato do remetente, pelo telefone ou pelo BSUID. */
function nomeDoPerfil(contatos: Objeto[], telefone: string | null, bsuid: string | null): string | null {
  const contato =
    contatos.find((c) => (telefone && c.wa_id === telefone) || (bsuid && c.user_id === bsuid)) ??
    (contatos.length === 1 ? contatos[0] : undefined);
  return texto(objeto(contato?.profile)?.name);
}

function lerReferral(v: unknown): Referral | null {
  const r = objeto(v);
  const sourceId = texto(r?.source_id);
  if (!sourceId) return null;
  const ctwaClid = texto(r?.ctwa_clid);
  const titulo = texto(r?.headline);
  const corpo = texto(r?.body);
  return { sourceId, ...(ctwaClid ? { ctwaClid } : {}), ...(titulo ? { titulo } : {}), ...(corpo ? { corpo } : {}) };
}

/** A localização vira texto, entre colchetes como os outros marcadores que o agente lê (A9). */
function localizacao(l: Objeto | null): string {
  const coordenadas =
    typeof l?.latitude === 'number' && typeof l.longitude === 'number' ? `${l.latitude}, ${l.longitude}` : null;
  const lugar = [texto(l?.name), texto(l?.address)].filter((p) => p !== null).join(', ');
  if (lugar && coordenadas) return `[o lead enviou uma localização: ${lugar} (${coordenadas})]`;
  return `[o lead enviou uma localização${lugar || coordenadas ? `: ${lugar || coordenadas}` : ''}]`;
}

const STATUS: Record<string, EventoStatus['status']> = {
  sent: 'enviada',
  delivered: 'entregue',
  read: 'lida',
  failed: 'falhou',
};

function lerStatus(s: Objeto, phoneNumberId: string): EventoStatus | null {
  const status = STATUS[texto(s.status) ?? ''];
  if (!status) return null; // status que não mexe na entrega
  const waMessageId = texto(s.id);
  const quando = data(s.timestamp);
  if (!waMessageId || !quando) throw new Error(`status do WhatsApp malformado: ${JSON.stringify(s)}`);
  const erro = lista(s.errors)[0];
  return {
    tipo: 'status',
    phoneNumberId,
    waMessageId,
    status,
    data: quando,
    mensagemId: texto(s.biz_opaque_callback_data),
    codigoErro: erro ? codigo(erro) : null,
  };
}

function lerErro(e: Objeto, phoneNumberId: string): EventoErro {
  const detalhe = texto(objeto(e.error_data)?.details) ?? texto(e.message) ?? texto(e.title);
  return { tipo: 'erro', phoneNumberId, codigo: codigo(e), detalhe };
}

const codigo = (e: Objeto): string =>
  typeof e.code === 'number' || typeof e.code === 'string' ? String(e.code) : 'desconhecido';
