// Quando o lead aceita outro empreendimento, ele vira o produto ativo da conversa (spec,
// "Qualificação"). Só produto ativo pode ser o produto da conversa (A24).
// A origem da conversa (A37) não muda com a indicação aceita. O lead que chegou sem anúncio com
// produto não tem origem: o primeiro produto em que ele entra passa a ser a origem.
import type { Relogio, Transacao } from '../base/index.ts';

export async function definirProdutoAtivo(
  tx: Transacao,
  p: { conversaId: string; produtoId: string },
  relogio: Relogio,
): Promise<boolean> {
  const produto = await tx.produtos.findUnique({ where: { id: p.produtoId }, select: { status: true } });
  if (produto?.status !== 'ativo') return false;
  const agora = relogio.agora();
  await tx.conversas.update({
    where: { id: p.conversaId },
    data: { produtoAtivoId: p.produtoId, updatedAt: agora },
  });
  await tx.conversas.updateMany({
    where: { id: p.conversaId, produtoOrigemId: null },
    data: { produtoOrigemId: p.produtoId },
  });
  return true;
}
