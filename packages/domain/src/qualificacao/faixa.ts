// A faixa de renda que o lead escolhe, pelo código das faixas do produto, vira o que DadosLead guarda.
import type { Cliente, Transacao } from '../base/index.ts';
import type { FaixaRenda } from '../catalogo/index.ts';

export async function faixaDeRenda(
  db: Cliente | Transacao,
  produtoId: string,
  codigo: string,
): Promise<{ rendaMinSm: number | null; rendaMaxSm: number | null; rendaRecusada: boolean } | null> {
  const p = await db.produtos.findUnique({ where: { id: produtoId }, select: { faixasRenda: true } });
  const faixa = ((p?.faixasRenda ?? []) as unknown as FaixaRenda[]).find((f) => f.codigo === codigo);
  if (!faixa) return null;
  if (faixa.recusa) return { rendaMinSm: null, rendaMaxSm: null, rendaRecusada: true };
  return { rendaMinSm: faixa.deSm, rendaMaxSm: faixa.ateSm, rendaRecusada: false };
}
