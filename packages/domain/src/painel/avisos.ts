// Avisos do painel (B5): Notificacoes é o registro de handoffs, visitas novas e leads marcados
// para indicação (A37). O aviso fica não visto até alguém da equipe abrir a conversa ou a visita.
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import type { TipoNotificacao } from '../generated/prisma/enums.ts';
import { exigirPermissao } from './escopo.ts';

export type AvisosNaoVistos = { total: number; handoffs: number; visitas: number; indicacoes: number };

export async function contarAvisosNaoVistos(db: Db, ctx: CtxUsuario): Promise<AvisosNaoVistos> {
  exigirPermissao(ctx, 'alertas.ver');
  const grupos = await db.cliente(ctx).notificacoes.groupBy({
    by: ['tipo'],
    where: { tenantId: ctx.tenantId, vistaEm: null },
    _count: { _all: true },
  });
  const de = (tipo: string) => grupos.find((g) => g.tipo === tipo)?._count._all ?? 0;
  const handoffs = de('handoff');
  const visitas = de('visita_nova');
  const indicacoes = de('indicacao_pendente');
  return { total: handoffs + visitas + indicacoes, handoffs, visitas, indicacoes };
}

/** Abrir a visita marca o aviso dela. Abrir a conversa marca os avisos de handoff e de indicação dela. */
export type AlvoDoAviso = { visitaId: string } | { conversaId: string };

/**
 * Marca como vistos os avisos ainda não vistos do alvo, com a hora e quem abriu. Aviso que
 * alguém já viu não muda. Devolve quantos foram marcados.
 */
export async function marcarAvisosVistos(
  db: Db,
  ctx: CtxUsuario,
  alvo: AlvoDoAviso,
  relogio: Relogio,
): Promise<number> {
  exigirPermissao(ctx, 'alertas.ver');
  const agora = relogio.agora();
  const doAlvo =
    'visitaId' in alvo
      ? { visitaId: alvo.visitaId, tipo: 'visita_nova' as const }
      : { conversaId: alvo.conversaId, tipo: { in: ['handoff', 'indicacao_pendente'] as TipoNotificacao[] } };
  const r = await db.cliente(ctx).notificacoes.updateMany({
    where: { tenantId: ctx.tenantId, vistaEm: null, ...doAlvo },
    data: { vistaEm: agora, vistaPor: ctx.userId, updatedAt: agora },
  });
  return r.count;
}
