// Log de auditoria: só inserção. O banco também recusa UPDATE, DELETE e TRUNCATE em Eventos.
import type { Cliente } from './db.ts';
import type { Relogio } from './relogio.ts';
import type { Prisma } from './generated/prisma/client.ts';

export type NovoEvento = {
  tipo: string;
  entidade: string;
  entidadeId: string;
  ator: 'agente' | 'usuario' | 'sistema';
  userId?: string;
  dados?: Prisma.InputJsonValue;
};

export async function registrarEvento(
  tx: Pick<Cliente, 'eventos'>,
  evento: NovoEvento,
  relogio: Relogio,
): Promise<void> {
  const agora = relogio.agora();
  await tx.eventos.create({
    data: {
      tipo: evento.tipo,
      entidade: evento.entidade,
      entidadeId: evento.entidadeId,
      ator: evento.ator,
      userId: evento.userId ?? null,
      ...(evento.dados === undefined ? {} : { dados: evento.dados }),
      createdAt: agora,
      updatedAt: agora,
    },
  });
}
