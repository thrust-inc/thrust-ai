// Checagem de dono: toda escrita do turno começa conferindo, na própria transação, que o Turn
// ainda é deste worker, está rodando e não passou do prazo total (A4). Sem isso, um worker que
// acordou depois de perder a lease mandaria uma segunda resposta.
import { CTX_AGENTE, type Db, type Relogio, type Transacao } from '../base/index.ts';
import { LEASE_TURN_MS, travarConversa } from '../fila/index.ts';
import { ErroTurnoPerdido } from './erros.ts';

/** Prazo total do turno, contado de startedAt. */
export const PRAZO_TURNO_MS = 60_000;

/** O Turn que um worker pegou: o id e quem o pegou. */
export type TurnoEmCurso = { turnId: string; workerId: string };

export type TurnoDono = {
  id: string;
  conversaId: string;
  trigger: 'mensagem_lead' | 'nudge' | 'confirmacao' | 'lembrete' | 'verificacao';
  visitaId: string | null;
  startedAt: Date;
};

const ehDono = (turno: TurnoEmCurso, agora: Date) => ({
  id: turno.turnId,
  lockedBy: turno.workerId,
  status: 'rodando' as const,
  startedAt: { gt: new Date(agora.getTime() - PRAZO_TURNO_MS) },
});

/**
 * Roda fn numa transação que trava a conversa e confere o dono do Turn antes de tudo.
 * A conversa é travada antes do Turn, na mesma ordem da ENTRADA e da manutenção.
 * Lança ErroTurnoPerdido sem gravar nada se o turno não é mais deste worker.
 */
export async function comoDono<T>(
  db: Db,
  turno: TurnoEmCurso,
  relogio: Relogio,
  fn: (tx: Transacao, turn: TurnoDono, agora: Date) => Promise<T>,
): Promise<T> {
  const agora = relogio.agora();
  return db.cliente(CTX_AGENTE).$transaction(async (tx) => {
    const alvo = await tx.turns.findUnique({ where: { id: turno.turnId }, select: { conversaId: true } });
    if (!alvo) throw new ErroTurnoPerdido(turno.turnId);
    await travarConversa(tx, alvo.conversaId);
    const { count } = await tx.turns.updateMany({ where: ehDono(turno, agora), data: { updatedAt: agora } });
    if (count === 0) throw new ErroTurnoPerdido(turno.turnId);
    const turn = await tx.turns.findUniqueOrThrow({
      where: { id: turno.turnId },
      select: { id: true, conversaId: true, trigger: true, visitaId: true, startedAt: true },
    });
    return fn(tx, { ...turn, startedAt: turn.startedAt! }, agora);
  });
}

/** Renova a lease (o worker chama a cada 20 s). Falso se o turno não é mais dele. */
export async function renovarLease(db: Db, turno: TurnoEmCurso, relogio: Relogio): Promise<boolean> {
  const agora = relogio.agora();
  const { count } = await db.cliente(CTX_AGENTE).turns.updateMany({
    where: ehDono(turno, agora),
    data: { lockedUntil: new Date(agora.getTime() + LEASE_TURN_MS), updatedAt: agora },
  });
  return count > 0;
}
