// Catálogo de produtos: carga pelo script de import (C7).
export { lerArquivoProduto, ErroArquivoProduto, CAMPOS_QUALIFICACAO } from './arquivo.ts';
export { importarProduto } from './importar.ts';
export type {
  CargaProduto,
  CriteriosQualificacao,
  CampoQualificacao,
  FaixaRenda,
  InstrucoesPorPolitica,
} from './arquivo.ts';
