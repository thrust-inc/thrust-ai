// Storage de mídia no Spaces: o worker grava e lê os arquivos, e o painel entrega à equipe por URL assinada.
export { criarArmazenamentoSpaces, armazenamentoDesligado } from './spaces.ts';
export type { Armazenamento, ArmazenamentoSpaces, ConfigSpaces } from './spaces.ts';
export { lerConfigSpaces } from './config.ts';
