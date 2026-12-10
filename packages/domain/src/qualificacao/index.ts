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
export {
  gravarDadosLead,
  recalcularQualificacoes,
  marcarInteresse,
  paraCompatibilidade,
  produtoParaCompatibilidade,
} from './qualificacao.ts';
export type { DadosLeadInformados, QualificacaoCalculada, Interesse, ResultadoMarcacao } from './qualificacao.ts';
export {
  buscarProdutos,
  buscarIndicacoes,
  marcarSeNaoHaIndicacao,
  MAXIMO_PRODUTOS_BUSCA,
  ORIENTACAO_INDICACAO,
} from './busca.ts';
export type { FiltrosBusca, ProdutoEncontrado, ResultadoBuscaIndicacoes } from './busca.ts';
export { definirPerfilComprador, registrarFicha } from './ficha.ts';
export type { FichaProduto } from './ficha.ts';
export { faixaDeRenda, rendaInformada } from './faixa.ts';
export { consultarPrecoPlanta } from './preco.ts';
export type { PrecoPlanta, OpcaoPreco } from './preco.ts';
