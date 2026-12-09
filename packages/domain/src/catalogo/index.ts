// Catálogo de produtos: carga pelo script de import (C7).
export { lerArquivoProduto, ErroArquivoProduto, CAMPOS_QUALIFICACAO, REQUISITOS_QUALIFICACAO } from './arquivo.ts';
export { importarProduto } from './importar.ts';
export { avaliarProdutoCompleto, ErroProdutoIncompleto } from './completo.ts';
export type { ProdutoCompleto } from './completo.ts';
export type {
  CargaProduto,
  CriteriosQualificacao,
  CampoQualificacao,
  FaixaRenda,
  InstrucoesPorPolitica,
  RequisitoQualificacao,
} from './arquivo.ts';
export { consultarProduto } from './consulta.ts';
export type { ItemProduto, ResumoProduto, ResultadoConsulta } from './consulta.ts';
export { acharTermoReservado, conferirAssuntosReservados } from './reservado.ts';
export type { AssuntoReservado } from './reservado.ts';
export { resolverAnuncio } from './anuncio.ts';
export type { AnuncioResolvido, PersonaContexto } from './anuncio.ts';
