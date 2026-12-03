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

/** Tokens de uma ida ao modelo. tokensCache é a parte da entrada lida do cache, cobrada mais barato. */
export type Uso = { tokensEntrada: number; tokensSaida: number; tokensCache: number };

export type RespostaModelo = { chamadas: ChamadaTool[]; uso: Uso };

export interface Modelo {
  readonly nome: string;
  gerar(pedido: PedidoModelo, opcoes: { signal?: AbortSignal }): Promise<RespostaModelo>;
}
