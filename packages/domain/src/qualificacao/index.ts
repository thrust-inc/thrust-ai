// Qualificação: compatibilidade e enquadramento calculados pelo DOMAIN (A21, B9).
export { enquadrar } from './enquadramento.ts';
export type { CategoriaParaEnquadrar, LeadParaEnquadrar, Enquadramento } from './enquadramento.ts';
export { avaliarCompatibilidade, salarioMinimoEm } from './compatibilidade.ts';
export type {
  DadosParaCompatibilidade,
  ProdutoParaCompatibilidade,
  RequisitoQualificacao,
  Compatibilidade,
} from './compatibilidade.ts';
export { gravarDadosLead, recalcularQualificacoes, marcarInteresse } from './qualificacao.ts';
export type { DadosLeadInformados, QualificacaoCalculada, Interesse, ResultadoMarcacao } from './qualificacao.ts';
