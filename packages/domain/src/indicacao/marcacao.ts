// Marcação para a equipe (A37): quando não há produto a indicar, o lead fica marcado no painel,
// num aviso do tipo indicacao_pendente, e a equipe decide. A conversa continua ativa, sem handoff.
// Uma marcação só, não vista, por conversa e motivo: o lead que insiste não enche o painel.
import type { Relogio, Transacao } from '../base/index.ts';
import { notificarEquipe } from '../efeitos/index.ts';

export const MOTIVOS_INDICACAO = Object.freeze(['produto_nao_serve', 'pediu_outro_produto', 'sem_produto'] as const);
export type MotivoIndicacao = (typeof MOTIVOS_INDICACAO)[number];

/**
 * O motivo sai do estado do lead: desqualificado no produto de origem, o produto não serve; com
 * origem e sem desqualificação nela, ele pediu outro produto; sem origem, a busca não achou produto.
 */
async function motivoDe(tx: Transacao, leadId: string, produtoOrigemId: string | null): Promise<MotivoIndicacao> {
  if (!produtoOrigemId) return 'sem_produto';
  const q = await tx.qualificacoes.findUnique({
    where: { leadId_produtoId: { leadId, produtoId: produtoOrigemId } },
    select: { status: true },
  });
  return q?.status === 'desqualificado' ? 'produto_nao_serve' : 'pediu_outro_produto';
}

export async function marcarIndicacaoPendente(
  tx: Transacao,
  p: { conversaId: string; leadId: string },
  relogio: Relogio,
): Promise<MotivoIndicacao> {
  const { produtoOrigemId } = await tx.conversas.findUniqueOrThrow({
    where: { id: p.conversaId },
    select: { produtoOrigemId: true },
  });
  const motivo = await motivoDe(tx, p.leadId, produtoOrigemId);
  const pendente = await tx.notificacoes.findFirst({
    where: {
      conversaId: p.conversaId,
      tipo: 'indicacao_pendente',
      vistaEm: null,
      payload: { path: ['motivo'], equals: motivo },
    },
    select: { id: true },
  });
  if (!pendente) {
    await notificarEquipe(
      tx,
      { conversaId: p.conversaId, tipo: 'indicacao_pendente', payload: { motivo, produtoOrigemId } },
      relogio,
    );
  }
  return motivo;
}
