// Regra de envio numa função só, usada pelo GUARD (tools) e pelo VALIDAR ENVIO (SAÍDA).

/** Janela de 24 h: só mensagem do lead a renova. */
export const JANELA_MS = 24 * 3600_000;

/** Quem iniciou a mensagem: resposta ao lead, ou nudge e envio de visita. */
export type Iniciativa = 'lead' | 'thrust';

export type EstadoEnvio = {
  status: 'ativa' | 'com_humano' | 'encerrada';
  dataUltimaEntrada: Date | null;
  dataOptOut: Date | null;
  /** Pedido de opt-out à espera da confirmação do lead (B7). */
  dataPedidoOptOut: Date | null;
};

export type ResultadoValidacao = { ok: true } | { ok: false; codigo: 'janela_fechada' | 'opt_out' };

/**
 * Janela aberta e, para o que a Thrust inicia, sem opt-out nem pedido de opt-out pendente.
 * Depois do opt-out, o agente ainda responde ao lead que voltou a escrever.
 */
export function validarEnvio(conversa: EstadoEnvio, iniciativa: Iniciativa, agora: Date): ResultadoValidacao {
  if (!conversa.dataUltimaEntrada || agora.getTime() - conversa.dataUltimaEntrada.getTime() >= JANELA_MS) {
    return { ok: false, codigo: 'janela_fechada' };
  }
  if (iniciativa === 'thrust' && (conversa.dataOptOut || conversa.dataPedidoOptOut)) {
    return { ok: false, codigo: 'opt_out' };
  }
  return { ok: true };
}

/** O turno de mensagem do lead responde; os outros (nudge, envios de visita) iniciam. */
export function iniciativaDoTrigger(trigger: string | null | undefined): Iniciativa {
  return !trigger || trigger === 'mensagem_lead' ? 'lead' : 'thrust';
}
