// Interface do modelo: o runtime fala com ela, e a OpenAI e o modelo falso dos testes a implementam.

/** JSON schema dos parâmetros que o modelo preenche. Os ids nunca entram aqui: o runtime os injeta. */
export type SchemaParametros = {
  type: 'object';
  properties: Record<string, Record<string, unknown>>;
  required: string[];
  additionalProperties: false;
};

export type DefinicaoTool = { nome: string; descricao: string; parametros: SchemaParametros };

export type ItemEntrada =
  | { tipo: 'mensagem'; papel: 'user' | 'assistant'; texto: string }
  | { tipo: 'chamada'; callId: string; nome: string; argumentos: string }
  | { tipo: 'resultado'; callId: string; saida: string };

export type PedidoModelo = { instrucoes: string; entrada: ItemEntrada[]; tools: DefinicaoTool[] };

export type ChamadaTool = { callId: string; nome: string; argumentos: string };

export type Uso = { tokensEntrada: number; tokensSaida: number };

export type RespostaModelo = { chamadas: ChamadaTool[]; uso: Uso };

/** Preço em US$ por milhão de tokens. */
export type Preco = { entradaPorMilhaoUsd: number; saidaPorMilhaoUsd: number };

export interface Modelo {
  readonly nome: string;
  readonly preco: Preco;
  gerar(pedido: PedidoModelo, opcoes: { signal?: AbortSignal }): Promise<RespostaModelo>;
}

export function custoUsd(uso: Uso, preco: Preco): number {
  const custo = (uso.tokensEntrada * preco.entradaPorMilhaoUsd + uso.tokensSaida * preco.saidaPorMilhaoUsd) / 1e6;
  return Math.round(custo * 1e6) / 1e6;
}
