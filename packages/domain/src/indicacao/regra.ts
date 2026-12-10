// Indicação entre produtos (A37). Cada produto declara se indica e se pode ser indicado, e a regra
// vale nos dois sentidos: a indicação da origem para o destino só existe quando os dois campos
// permitem. `nenhum` nunca permite, `mesma_incorporadora` exige a mesma incorporadora dos dois
// lados, e `todos` sempre permite. A incorporadora do produto é o tenant dele.
export const INDICACOES = Object.freeze(['nenhum', 'mesma_incorporadora', 'todos'] as const);
export type Indicacao = (typeof INDICACOES)[number];

export interface ProdutoNaIndicacao {
  indicacao: Indicacao;
  tenantId: string;
}

const ladoPermite = (lado: ProdutoNaIndicacao, outro: ProdutoNaIndicacao) =>
  lado.indicacao === 'todos' || (lado.indicacao === 'mesma_incorporadora' && lado.tenantId === outro.tenantId);

export function indicacaoPermitida(origem: ProdutoNaIndicacao, destino: ProdutoNaIndicacao): boolean {
  return ladoPermite(origem, destino) && ladoPermite(destino, origem);
}
