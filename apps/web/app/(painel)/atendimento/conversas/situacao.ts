// A linha de situação de cada conversa na lista do CHAT: um texto curto e se ela pede a equipe agora.
import type { ConversaDaLista } from './tipos.ts';

export const ROTULO_STATUS: Record<ConversaDaLista['status'], string> = {
  ativa: 'Com o agente',
  com_humano: 'Com a equipe',
  encerrada: 'Encerrada',
};

/** `atencao` pinta a bolinha: alguém da equipe precisa abrir a conversa. */
export type Situacao = { texto: string; atencao: boolean };

/** Tempo desde a data: "há 12 min", "há 1 h 40", "há 2 dias". */
export function formatarEspera(desde: Date | string, agora: Date): string {
  const min = Math.floor((agora.getTime() - new Date(desde).getTime()) / 60_000);
  if (min < 1) return 'há menos de 1 min';
  if (min < 60) return `há ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return min % 60 ? `há ${horas} h ${String(min % 60).padStart(2, '0')}` : `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

/**
 * Pede atenção a conversa com a equipe em que o lead escreveu por último, e a que chegou e ninguém
 * abriu: nessa, a última mensagem costuma ser a do agente, avisando da passagem.
 */
export function situacaoDaConversa(
  c: Pick<ConversaDaLista, 'status' | 'aguardandoResposta' | 'avisosNaoVistos' | 'ultimaAtividade'>,
  agora: Date,
): Situacao {
  if (c.aguardandoResposta) {
    return { texto: `Espera resposta ${formatarEspera(c.ultimaAtividade, agora)}`, atencao: true };
  }
  return { texto: ROTULO_STATUS[c.status], atencao: c.status === 'com_humano' && c.avisosNaoVistos > 0 };
}
