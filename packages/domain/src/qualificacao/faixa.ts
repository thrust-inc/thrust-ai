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

/**
 * A renda como o lead a disse (A29): um valor em reais, em salários mínimos, uma faixa do produto
 * ou a recusa. Os campos que não valem para a forma escolhida são apagados, para uma resposta nova
 * não conviver com a antiga.
 */
export function rendaInformada(
  r:
    | { reais: number }
    | { salariosMinimos: number }
    | { faixa: { deSm: number; ateSm: number | null } }
    | { recusada: true },
): { renda: number | null; rendaMinSm: number | null; rendaMaxSm: number | null; rendaRecusada: boolean } {
  if ('reais' in r) return { renda: r.reais, rendaMinSm: null, rendaMaxSm: null, rendaRecusada: false };
  if ('salariosMinimos' in r) {
    return { renda: null, rendaMinSm: r.salariosMinimos, rendaMaxSm: r.salariosMinimos, rendaRecusada: false };
  }
  if ('faixa' in r) return { renda: null, rendaMinSm: r.faixa.deSm, rendaMaxSm: r.faixa.ateSm, rendaRecusada: false };
  return { renda: null, rendaMinSm: null, rendaMaxSm: null, rendaRecusada: true };
}
