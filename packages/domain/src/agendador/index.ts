// Agendador: task do crontab, a cada minuto. Calcula, a partir do estado, os envios de visita e os
// nudges vencidos. Um envio pode sair até 1 minuto depois do horário.
import type { Db, Relogio } from '../base/index.ts';
import { agendarNudges } from './nudges.ts';
import { agendarEnviosDeVisita } from './visitas.ts';

/**
 * Com o agente pausado (A51), os nudges não saem, e os envios de visita saem como template, como
 * numa conversa com a equipe.
 */
export async function executarAgendador(
  db: Db,
  relogio: Relogio,
  opcoes: { agentePausado?: boolean } = {},
): Promise<void> {
  await agendarEnviosDeVisita(db, relogio, opcoes);
  if (!opcoes.agentePausado) await agendarNudges(db, relogio);
}

export { agendarEnviosDeVisita, desfazerEnvioDeVisita, horariosDosEnvios, dataEHoraPorExtenso } from './visitas.ts';
export { HORA_VERIFICACAO_2, PRAZO_SEM_RESULTADO_MS } from './visitas.ts';
export { agendarNudges, emSilencio, NUDGES_POR_JANELA, INTERVALO_NUDGE_MS, SILENCIO } from './nudges.ts';
export {
  sincronizarTemplates,
  lerNomeDoTemplate,
  variaveisDoCorpo,
  renderizarTemplate,
  statusDeAprovacao,
  escolherTemplate,
  FINALIDADE,
  FINALIDADE_OUTRA,
  STATUS_REMOVIDO,
  VARIAVEIS_CONHECIDAS,
  IDIOMA_TEMPLATES,
} from './templates.ts';
export type { EnvioVisita } from './templates.ts';
