// Compatibilidade (B9): o que o lead declarou atende aos critérios do produto? O modelo coleta,
// o DOMAIN julga. Função pura: o salário mínimo vem de quem chama, pela data do relógio.
import type { FormaPagamento, Finalidade, UsoImovel } from '../generated/prisma/enums.ts';
import type { CampoQualificacao, CriteriosQualificacao, RequisitoQualificacao } from '../catalogo/index.ts';
import { enquadrar, type CategoriaParaEnquadrar, type Enquadramento } from './enquadramento.ts';

/** Salário mínimo nacional por início de vigência, do mais novo para o mais antigo. */
const SALARIOS_MINIMOS: { desde: string; valor: number }[] = [
  { desde: '2026-01-01', valor: 1621 }, // Decreto 12.797/2025
  { desde: '2025-01-01', valor: 1518 }, // Decreto 12.342/2024
];

export function salarioMinimoEm(data: Date): number {
  const dia = data.toISOString().slice(0, 10);
  const vigente = SALARIOS_MINIMOS.find((s) => s.desde <= dia);
  if (!vigente) throw new Error(`sem salário mínimo cadastrado para ${dia}`);
  return vigente.valor;
}

export interface DadosParaCompatibilidade {
  finalidade: Finalidade | null;
  formaPagamento: FormaPagamento | null;
  /** Faixa em salários mínimos (topo vazio = sem teto), "recusada" ou ainda não informada. */
  renda: { minSm: number; maxSm: number | null } | 'recusada' | null;
  usoPretendido: UsoImovel | null;
  regioes: string[];
  prazoMeses: number | null;
  financiamento: string | null;
  /** O lead disse se tem imóvel próprio; null = não disse. */
  possuiImovel: boolean | null;
}

export interface ProdutoParaCompatibilidade {
  criterios: CriteriosQualificacao;
  /** Renda familiar mínima em reais, para compra financiada. */
  rendaMinima: number | null;
  financiamentosAceitos: string[];
  regioesAtendidas: string[];
  prazoMaximoMeses: number | null;
  tipologias: { codigo: string; rendaMinima: number | null }[];
  categorias: CategoriaParaEnquadrar[];
}

export type { RequisitoQualificacao };

export interface Compatibilidade {
  /** a_contornar: um requisito contornável não bate, e o lead ainda não disse que não tem contorno. */
  resultado: 'compativel' | 'incompleto' | 'a_contornar' | 'incompativel';
  camposFaltando: CampoQualificacao[];
  /** O requisito que decide o resultado: o impeditivo ou sem contorno primeiro, depois o contornável. */
  requisitoNaoAtendido: RequisitoQualificacao | null;
  /** O requisito que não bate ainda aceita contorno. */
  contornavel: boolean;
  /** Todos os requisitos que não batem, na ordem da conferência. */
  requisitosNaoAtendidos: RequisitoQualificacao[];
  enquadramento: Enquadramento;
  tipologiasCompativeis: string[];
}

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .toLowerCase();

export function avaliarCompatibilidade(
  d: DadosParaCompatibilidade,
  p: ProdutoParaCompatibilidade,
  salarioMinimo: number,
  /** Requisitos contornáveis que o lead disse não ter como contornar, neste produto. */
  semContorno: readonly RequisitoQualificacao[] = [],
): Compatibilidade {
  const informado: Record<CampoQualificacao, boolean> = {
    objetivo: d.finalidade !== null,
    formaPagamento: d.formaPagamento !== null,
    faixaRenda: d.renda !== null, // "prefiro não informar" é resposta
    regiao: d.regioes.length > 0,
    prazo: d.prazoMeses !== null,
    financiamento: d.financiamento !== null,
    imovelProprio: d.possuiImovel !== null,
  };
  const valorDoCampo: Partial<Record<CampoQualificacao, string | null>> = {
    objetivo: d.finalidade,
    formaPagamento: d.formaPagamento,
    financiamento: d.financiamento,
  };
  const exigidos = [
    ...p.criterios.obrigatorios,
    ...p.criterios.condicionais.filter((c) => valorDoCampo[c.quando.campo] === c.quando.valor).map((c) => c.campo),
    ...(p.criterios.semImovelProprio ? (['imovelProprio'] as const) : []),
  ];
  const camposFaltando = [...new Set(exigidos)].filter((c) => !informado[c]);

  const faixa = d.renda === null || d.renda === 'recusada' ? d.renda : { deSm: d.renda.minSm, ateSm: d.renda.maxSm };
  const enquadramento = enquadrar({ faixa, uso: d.usoPretendido }, p.categorias);

  // A renda mínima mede a capacidade de financiar: compra à vista não passa por ela.
  const rendaMaxima =
    d.renda !== null && d.renda !== 'recusada' && d.formaPagamento !== 'a_vista'
      ? d.renda.maxSm === null
        ? Infinity
        : d.renda.maxSm * salarioMinimo
      : null;
  const tipologiasCompativeis = p.tipologias
    .filter((t) => rendaMaxima === null || t.rendaMinima === null || t.rendaMinima <= rendaMaxima)
    .map((t) => t.codigo);

  // Um dado declarado que contradiz o produto conta, mesmo que o critério não seja exigido.
  const naoAtendidos: RequisitoQualificacao[] = [];
  if (
    d.usoPretendido &&
    enquadrar({ faixa: null, uso: d.usoPretendido }, p.categorias).categoriasElegiveis.length === 0
  ) {
    naoAtendidos.push('uso');
  } else if (faixa !== null && faixa !== 'recusada' && enquadramento.categoriasElegiveis.length === 0) {
    naoAtendidos.push('rendaAcimaDoTeto');
  }
  if (
    rendaMaxima !== null &&
    ((p.rendaMinima !== null && rendaMaxima < p.rendaMinima) ||
      (p.tipologias.length > 0 && tipologiasCompativeis.length === 0))
  ) {
    naoAtendidos.push('rendaAbaixoDoMinimo');
  }
  const atendidas = new Set(p.regioesAtendidas.map(normalizar));
  if (atendidas.size > 0 && d.regioes.length > 0 && !d.regioes.some((r) => atendidas.has(normalizar(r)))) {
    naoAtendidos.push('regiao');
  }
  if (p.prazoMaximoMeses !== null && d.prazoMeses !== null && d.prazoMeses > p.prazoMaximoMeses) {
    naoAtendidos.push('prazo');
  }
  const aceitos = new Set(p.financiamentosAceitos.map(normalizar));
  if (aceitos.size > 0 && d.financiamento !== null && d.formaPagamento !== 'a_vista') {
    if (!aceitos.has(normalizar(d.financiamento))) naoAtendidos.push('financiamento');
  }
  if (p.criterios.semImovelProprio && d.possuiImovel === true) naoAtendidos.push('imovelProprio');

  // Impeditivo, ou contornável sem contorno, reprova; o contornável espera o lead (A36).
  const impeditivos = new Set(p.criterios.impeditivos ?? []);
  const reprova = naoAtendidos.find((r) => impeditivos.has(r) || semContorno.includes(r));
  const requisito = reprova ?? naoAtendidos[0] ?? null;

  return {
    resultado: reprova
      ? 'incompativel'
      : requisito
        ? 'a_contornar'
        : camposFaltando.length
          ? 'incompleto'
          : 'compativel',
    camposFaltando,
    requisitoNaoAtendido: requisito,
    contornavel: requisito !== null && !reprova,
    requisitosNaoAtendidos: naoAtendidos,
    enquadramento,
    tipologiasCompativeis,
  };
}
