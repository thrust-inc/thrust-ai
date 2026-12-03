// Quando o lead aceita outro empreendimento, ele vira o produto ativo da conversa (spec,
// "Qualificação"). Só produto ativo pode ser o produto da conversa (A24).
import type { Relogio, Transacao } from '../base/index.ts';

export async function definirProdutoAtivo(
  tx: Transacao,
  p: { conversaId: string; produtoId: string },
  relogio: Relogio,
): Promise<boolean> {
  const produto = await tx.produtos.findUnique({ where: { id: p.produtoId }, select: { status: true } });
  if (produto?.status !== 'ativo') return false;
  await tx.conversas.update({
    where: { id: p.conversaId },
    data: { produtoAtivoId: p.produtoId, updatedAt: relogio.agora() },
  });
  return true;
}
