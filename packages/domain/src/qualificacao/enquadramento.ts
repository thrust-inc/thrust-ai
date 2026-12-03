// Enquadramento (A21): a faixa de renda e o uso pretendido dão as categorias de unidade em que
// o lead pode comprar. O resultado vai para a ficha do especialista, nunca para o lead.
import type { UsoImovel } from '../generated/prisma/enums.ts';

export interface CategoriaParaEnquadrar {
  codigo: string;
  /** Teto de renda familiar em salários mínimos; vazio = sem teto. */
  tetoRendaSm: number | null;
  usosPermitidos: UsoImovel[];
}

export interface LeadParaEnquadrar {
  /** Faixa declarada em salários mínimos, "recusada" ("prefiro não informar") ou ainda não informada. */
  faixa: { deSm: number; ateSm: number | null } | 'recusada' | null;
  uso: UsoImovel | null;
}

export interface Enquadramento {
  categoriasElegiveis: string[];
  /** Sem a faixa de renda, as categorias saem só pelo uso e o especialista confirma. */
  aConfirmar: boolean;
}

export function enquadrar(lead: LeadParaEnquadrar, categorias: CategoriaParaEnquadrar[]): Enquadramento {
  const { faixa, uso } = lead;
  const porUso = categorias.filter((c) => uso === null || c.usosPermitidos.includes(uso));
  if (faixa === null || faixa === 'recusada') {
    return { categoriasElegiveis: porUso.map((c) => c.codigo), aConfirmar: true };
  }
  // A renda mínima da faixa precisa ficar abaixo do teto: "até 6" cabe no teto 6, "de 6 a 10" não.
  const elegiveis = porUso.filter((c) => c.tetoRendaSm === null || faixa.deSm < c.tetoRendaSm);
  return { categoriasElegiveis: elegiveis.map((c) => c.codigo), aConfirmar: false };
}
