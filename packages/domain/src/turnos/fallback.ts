// Fallback de turno falho (A16): o lead que escreveu e ficou sem resposta recebe o aviso fixo.
// Nos turnos que a Thrust inicia (nudge e envios de visita), ou com a janela fechada, fica só um
// marcador interno no CHAT: o lead não estava esperando nada.
import type { Transacao } from '../base/index.ts';
import { TEXTOS_FIXOS } from '../controle/index.ts';
import { enfileirarEnvio, iniciativaDoTrigger, validarEnvio } from '../saida/index.ts';

export const MARCADOR_TURNO_FALHO = '[o turno do agente falhou e nenhuma mensagem foi enviada ao lead]';

/** Para o turno que termina em falhou, com a conversa travada. Turno que já respondeu não recebe nada. */
export async function aplicarFallback(
  tx: Transacao,
  turn: { id: string; conversaId: string },
  agora: Date,
  tipo?: 'midia',
): Promise<void> {
  const respondeu = await tx.mensagens.count({ where: { turnId: turn.id, direcao: 'saida' } });
  if (respondeu > 0) return;
  const { trigger } = await tx.turns.findUniqueOrThrow({ where: { id: turn.id }, select: { trigger: true } });
  const conversa = await tx.conversas.findUniqueOrThrow({ where: { id: turn.conversaId } });
  const avisa = iniciativaDoTrigger(trigger) === 'lead' && validarEnvio(conversa, 'lead', agora).ok;
  const base = {
    conversaId: turn.conversaId,
    turnId: turn.id,
    direcao: 'saida',
    origem: 'fallback',
    createdAt: agora,
    updatedAt: agora,
  } as const;
  if (!avisa) {
    await tx.mensagens.create({ data: { ...base, texto: MARCADOR_TURNO_FALHO, interna: true } });
    return;
  }
  const m = await tx.mensagens.create({
    data: {
      ...base,
      texto: tipo === 'midia' ? TEXTOS_FIXOS.midiaNaoAbre : TEXTOS_FIXOS.turnoFalho,
      status: 'pendente',
    },
    select: { id: true },
  });
  await enfileirarEnvio(tx, m.id);
}
