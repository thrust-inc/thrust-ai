// A trava da indicação (A37): responde se o lead pode ir para um produto. Vale a regra do produto
// de origem da conversa, e não a do produto ativo. A busca filtra por ela, e toda tool do agente
// que recebe produtoId a confere antes de agir. A equipe, no painel, não passa por ela.
// O lead sem origem não tem regra a seguir: a busca o leva a qualquer produto ativo que sirva.
// Produto em que o lead já tem qualificação ou visita continua permitido: ele já está lá.
import type { Cliente, Transacao } from '../base/index.ts';
import { indicacaoPermitida, type ProdutoNaIndicacao } from './regra.ts';

export type ProdutoDaTrava = ProdutoNaIndicacao & { id: string };

export interface TravaIndicacao {
  origem: ProdutoDaTrava | null;
  permite(destino: ProdutoDaTrava): boolean;
}

export async function travaDaConversa(
  db: Cliente | Transacao,
  p: { conversaId: string; leadId: string },
): Promise<TravaIndicacao> {
  const { produtoOrigem: origem } = await db.conversas.findUniqueOrThrow({
    where: { id: p.conversaId },
    select: { produtoOrigem: { select: { id: true, indicacao: true, tenantId: true } } },
  });
  if (!origem) return { origem: null, permite: () => true };
  const [qualificacoes, visitas] = await Promise.all([
    db.qualificacoes.findMany({ where: { leadId: p.leadId }, select: { produtoId: true } }),
    db.visitas.findMany({ where: { leadId: p.leadId }, select: { produtoId: true }, distinct: ['produtoId'] }),
  ]);
  const doLead = new Set([...qualificacoes, ...visitas].map((x) => x.produtoId));
  return {
    origem,
    permite: (destino) => destino.id === origem.id || doLead.has(destino.id) || indicacaoPermitida(origem, destino),
  };
}

/** Produto que não existe passa: quem recusa é a função que ia agir nele. */
export async function podeIrParaProduto(
  db: Cliente | Transacao,
  p: { conversaId: string; leadId: string; produtoId: string },
): Promise<boolean> {
  const destino = await db.produtos.findUnique({
    where: { id: p.produtoId },
    select: { id: true, indicacao: true, tenantId: true },
  });
  if (!destino) return true;
  return (await travaDaConversa(db, p)).permite(destino);
}
