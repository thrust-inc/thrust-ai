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
  | { tipo: 'mensagem'; papel: 'user' | 'assistant' | 'developer'; texto: string }
  | { tipo: 'chamada'; callId: string; nome: string; argumentos: string }
  | { tipo: 'resultado'; callId: string; saida: string };

export type PedidoModelo = { instrucoes: string; entrada: ItemEntrada[]; tools: DefinicaoTool[] };

export type ChamadaTool = { callId: string; nome: string; argumentos: string };

/**
 * Tokens de uma ida ao modelo. Os de cache são parte de tokensEntrada, cada um com o seu preço:
 * lidos do cache saem mais baratos, e gravados no cache saem mais caros (GPT-5.6 em diante).
 */
export type Uso = { tokensEntrada: number; tokensSaida: number; tokensCacheLido: number; tokensCacheGravado: number };

/** O texto é o que o modelo escreveu fora das tools: o lead não o recebe, e o runtime o registra (A27). */
export type RespostaModelo = { chamadas: ChamadaTool[]; texto: string; uso: Uso };

export interface Modelo {
  readonly nome: string;
  gerar(pedido: PedidoModelo, opcoes: { signal?: AbortSignal }): Promise<RespostaModelo>;
}
