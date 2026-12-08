import type { Db, Relogio, Transacao } from '../base/index.ts';
import { enfileirarTurno } from '../entrada/index.ts';
import { comoDono, type TurnoEmCurso } from './dono.ts';
import { ErroTurnoPerdido } from './erros.ts';
import { aplicarFallback } from './fallback.ts';

/** Os tokens não entram aqui: são somados a cada ida ao modelo (somarUsoTurno). */
export type ResultadoTurno = {
  status: 'ok' | 'falhou';
  lastError?: string;
  /** Qual aviso o lead recebe quando o turno falha: o padrão, ou o da mídia que não abriu. */
  fallback?: 'midia';
};

/** Se a conversa tem um Turn pendente, enfileira o job dele no runAt. */
export async function enfileirarPendente(tx: Transacao, conversaId: string): Promise<void> {
  const pendente = await tx.turns.findFirst({ where: { conversaId, status: 'pendente' }, select: { runAt: true } });
  if (pendente) await enfileirarTurno(tx, conversaId, pendente.runAt);
}

/**
 * Grava o fim do turno, aplica o fallback se ele falhou e enfileira o próximo pendente.
 * Para quem já conferiu o dono na transação.
 */
export async function encerrarTurno(
  tx: Transacao,
  turn: { id: string; conversaId: string },
  r: ResultadoTurno,
  agora: Date,
): Promise<void> {
  await tx.turns.update({
    where: { id: turn.id },
    data: {
      status: r.status,
      lockedUntil: null,
      lastError: r.lastError ?? null,
      updatedAt: agora,
    },
  });
  if (r.status === 'falhou') await aplicarFallback(tx, turn, agora, r.fallback);
  await enfileirarPendente(tx, turn.conversaId);
}

/**
 * Grava o fim do turno, conferindo o dono, e enfileira o próximo Turn pendente da conversa.
 * Falso se o worker perdeu o turno: nada é gravado.
 */
export async function finalizarTurno(
  db: Db,
  turno: TurnoEmCurso,
  r: ResultadoTurno,
  relogio: Relogio,
): Promise<boolean> {
  try {
    await comoDono(db, turno, relogio, (tx, turn, agora) => encerrarTurno(tx, turn, r, agora));
    return true;
  } catch (erro) {
    if (erro instanceof ErroTurnoPerdido) return false;
    throw erro;
  }
}

/**
 * Parada no deploy (abortSignal): o turno volta para pendente com um job novo, sem esperar a
 * lease vencer. Se a conversa já tem outro pendente, este termina substituido: o pendente
 * responde tudo com o histórico completo.
 */
export async function devolverTurno(db: Db, turno: TurnoEmCurso, relogio: Relogio): Promise<void> {
  try {
    await comoDono(db, turno, relogio, (tx, turn, agora) => voltarParaFila(tx, turn.id, turn.conversaId, agora));
  } catch (erro) {
    if (!(erro instanceof ErroTurnoPerdido)) throw erro;
  }
}

/** Devolve o Turn à fila, ou o encerra como substituido se já há outro pendente. Conversa travada. */
export async function voltarParaFila(tx: Transacao, turnId: string, conversaId: string, agora: Date): Promise<void> {
  const outro = await tx.turns.findFirst({ where: { conversaId, status: 'pendente' }, select: { id: true } });
  if (outro) {
    await tx.turns.update({
      where: { id: turnId },
      data: { status: 'substituido', lockedUntil: null, updatedAt: agora },
    });
    await enfileirarPendente(tx, conversaId);
    return;
  }
  await tx.turns.update({
    where: { id: turnId },
    data: { status: 'pendente', lockedBy: null, lockedUntil: null, startedAt: null, runAt: agora, updatedAt: agora },
  });
  await enfileirarTurno(tx, conversaId, agora);
}
