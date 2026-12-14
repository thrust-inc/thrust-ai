// Mensagem nova durante o turno: a resposta que foi escrita sem ela é descartada, e o turno seguinte
// responde tudo. Vale para o agente (responder) e para o portão de triagem.
import type { Transacao } from '../base/index.ts';
import { enfileirarPendente, type TurnoDono } from '../turnos/index.ts';

/**
 * Termina o turno como substituido se o lead escreveu depois do início dele. Depois de dois descartes
 * seguidos na conversa, devolve falso e a resposta sai mesmo assim.
 */
export async function substituirSeChegouNova(tx: Transacao, turn: TurnoDono, agora: Date): Promise<boolean> {
  const chegouNova = await tx.mensagens.findFirst({
    where: { conversaId: turn.conversaId, direcao: 'entrada', createdAt: { gt: turn.startedAt } },
    select: { id: true },
  });
  if (!chegouNova || (await doisDescartesSeguidos(tx, turn.conversaId, turn.id))) return false;
  await tx.turns.update({
    where: { id: turn.id },
    data: { status: 'substituido', lockedUntil: null, updatedAt: agora },
  });
  await enfileirarPendente(tx, turn.conversaId);
  return true;
}

/** Os dois últimos turnos terminados da conversa foram descartados por mensagem nova. */
async function doisDescartesSeguidos(tx: Transacao, conversaId: string, turnId: string): Promise<boolean> {
  const ultimos = await tx.turns.findMany({
    where: { conversaId, id: { not: turnId }, status: { in: ['ok', 'falhou', 'substituido'] } },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: 2,
    select: { status: true },
  });
  return ultimos.length === 2 && ultimos.every((t) => t.status === 'substituido');
}
