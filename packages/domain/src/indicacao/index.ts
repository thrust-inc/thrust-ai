// Indicação entre produtos (A37): a regra, a trava e a marcação para a equipe.
export { INDICACOES, indicacaoPermitida } from './regra.ts';
export type { Indicacao, ProdutoNaIndicacao } from './regra.ts';
export { travaDaConversa, podeIrParaProduto } from './trava.ts';
export type { ProdutoDaTrava, TravaIndicacao } from './trava.ts';
export { marcarIndicacaoPendente, MOTIVOS_INDICACAO } from './marcacao.ts';
export type { MotivoIndicacao } from './marcacao.ts';
