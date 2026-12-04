import type { Db, Relogio } from '../base/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { comoDono, type TurnoEmCurso } from './dono.ts';

export type NovaToolCall = { callId: string; tool: string; args: unknown; result: unknown };

/** Log de cada chamada de tool, para as evals. Confere o dono como as outras escritas do turno. */
export async function registrarToolCall(
  db: Db,
  turno: TurnoEmCurso,
  chamada: NovaToolCall,
  relogio: Relogio,
): Promise<void> {
  await comoDono(db, turno, relogio, async (tx, turn, agora) => {
    await tx.toolCalls.create({
      data: {
        turnId: turn.id,
        callId: chamada.callId,
        tool: chamada.tool,
        args: (chamada.args ?? {}) as Prisma.InputJsonValue,
        ...(chamada.result == null ? {} : { result: chamada.result as Prisma.InputJsonValue }),
        createdAt: agora,
        updatedAt: agora,
      },
    });
  });
}

/**
 * Texto que o modelo escreveu fora das tools (A27). O lead não o recebe: só responder fala com ele.
 * Fica em Eventos, para saber o que o modelo disse quando o turno terminou em silêncio.
 */
export async function registrarTextoForaDeTool(
  db: Db,
  turno: TurnoEmCurso,
  texto: string,
  relogio: Relogio,
): Promise<void> {
  await comoDono(db, turno, relogio, async (tx, turn) => {
    await registrarEvento(
      tx,
      { tipo: 'turno.texto_fora_de_tool', entidade: 'Turns', entidadeId: turn.id, ator: 'agente', dados: { texto } },
      relogio,
    );
  });
}
