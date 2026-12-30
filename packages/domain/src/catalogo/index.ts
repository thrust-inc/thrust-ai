// Catálogo de produtos: carga pelo script de import (C7).
export { lerArquivoProduto, ErroArquivoProduto } from './arquivo.ts';
export { importarProduto } from './importar.ts';
export { produtosCitados } from './nomes.ts';
export { avaliarProdutoCompleto, ErroProdutoIncompleto } from './completo.ts';
export type { ProdutoCompleto } from './completo.ts';
export type { CargaProduto, FaixaRenda, FormularioProduto, InstrucoesPorPolitica } from './arquivo.ts';
export { consultarProduto } from './consulta.ts';
export type { ItemProduto, ResumoProduto, ResultadoConsulta } from './consulta.ts';
export { acharTermoReservado, conferirAssuntosReservados } from './reservado.ts';
export type { AssuntoReservado } from './reservado.ts';
export { resolverAnuncio } from './anuncio.ts';
export type { AnuncioResolvido, PersonaContexto } from './anuncio.ts';
