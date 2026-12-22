// Adaptador do simulador: a tela do painel faz o papel do lead, sem a Meta.
// O payload imita o essencial do webhook (remetente, id, horário, referral) num formato próprio.
import type { AlvoDigitando, EventoMensagem, Referral, ResultadoEnvio } from '@thrust/domain';
import type { Canal } from './canal.ts';

/** Número da Thrust no simulador. Precisa existir em WaAccounts. */
export const PHONE_NUMBER_ID_SIMULADOR = 'simulador';

type MensagemSimulador = {
  id: string;
  telefone: string | null;
  bsuid: string | null;
  nome: string | null;
  texto: string;
  data: string;
  referral?: Referral;
  /** O id da opção em que o lead tocou, num botão ou numa lista. */
  opcaoId?: string;
};

export type PayloadSimulador = { origem: 'simulador'; mensagens: MensagemSimulador[] };

export function payloadSimulador(m: {
  telefone: string | null;
  bsuid?: string | null;
  nome?: string | null;
  texto: string;
  data: Date;
  id?: string;
  referral?: Referral;
  opcaoId?: string;
}): PayloadSimulador {
  return {
    origem: 'simulador',
    mensagens: [
      {
        id: m.id ?? `sim.${crypto.randomUUID()}`,
        telefone: m.telefone,
        bsuid: m.bsuid ?? null,
        nome: m.nome ?? null,
        texto: m.texto,
        data: m.data.toISOString(),
        ...(m.referral ? { referral: m.referral } : {}),
        ...(m.opcaoId ? { opcaoId: m.opcaoId } : {}),
      },
    ],
  };
}

export type OpcoesSimulador = {
  /** Chamado no indicador de digitação, para a tela mostrar "digitando...". */
  aoDigitar?: (alvo: AlvoDigitando) => Promise<void>;
};

export function criarCanalSimulador(opcoes: OpcoesSimulador = {}): Canal {
  return {
    lerEventos(payload) {
      if (!ehDoSimulador(payload)) return [];
      return payload.mensagens.map(lerMensagem);
    },
    // No simulador todo envio sai: a tela mostra o texto da mensagem gravada.
    enviarTexto: enviar,
    enviarMidia: enviar,
    enviarTemplate: enviar,
    enviarInterativa: enviar,
    async digitando(alvo) {
      await opcoes.aoDigitar?.(alvo);
    },
    async baixarMidia() {
      throw new Error('o simulador não recebe mídia');
    },
  };
}

async function enviar(): Promise<ResultadoEnvio> {
  return { status: 'enviada', waMessageId: `sim.${crypto.randomUUID()}` };
}

function ehDoSimulador(payload: unknown): payload is PayloadSimulador {
  return typeof payload === 'object' && payload !== null && (payload as { origem?: unknown }).origem === 'simulador';
}

function lerMensagem(m: MensagemSimulador): EventoMensagem {
  const texto = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
  const telefone = texto(m.telefone);
  const bsuid = texto(m.bsuid);
  const data = new Date(m.data);
  if (!texto(m.id) || (!telefone && !bsuid) || typeof m.texto !== 'string' || Number.isNaN(data.getTime())) {
    throw new Error(`payload do simulador malformado: ${JSON.stringify(m)}`);
  }
  return {
    tipo: 'mensagem',
    phoneNumberId: PHONE_NUMBER_ID_SIMULADOR,
    waMessageId: m.id,
    dataWhatsapp: data,
    de: { telefone, bsuid, nomePerfil: texto(m.nome) },
    texto: m.texto,
    ...(m.referral ? { referral: m.referral } : {}),
    ...(typeof m.opcaoId === 'string' && m.opcaoId ? { opcaoId: m.opcaoId } : {}),
  };
}
