import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import { enfileirar } from '../fila/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';

/**
 * Webhook: grava o payload bruto e enfileira processarEvento na mesma transação.
 * Quem chama responde 200 só depois que esta função resolve (commit feito).
 */
export async function registrarEventoEntrada(db: Db, payload: unknown, relogio: Relogio): Promise<{ id: string }> {
  const agora = relogio.agora();
  return db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    const evento = await tx.eventosEntrada.create({
      data: { payload: payload as Prisma.InputJsonValue, dataRecebimento: agora, createdAt: agora, updatedAt: agora },
      select: { id: true },
    });
    await enfileirar(tx, 'processarEvento', { eventoId: evento.id });
    return evento;
  });
}
