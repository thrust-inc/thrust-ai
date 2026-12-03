// Modelo da OpenAI pela Responses API. O SDK repete sozinho erro de conexão, timeout, 429 e 5xx
// (maxRetries 3, timeout 30 s, conforme a spec; os padrões do SDK são 2 e 10 minutos).
import OpenAI from 'openai';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import type { ItemEntrada, Modelo, Preco } from './modelo.ts';

export type ConfigOpenAI = { apiKey: string; modelo: string; preco: Preco };

export function criarModeloOpenAI(config: ConfigOpenAI): Modelo {
  const cliente = new OpenAI({ apiKey: config.apiKey, maxRetries: 3, timeout: 30_000 });
  return {
    nome: config.modelo,
    preco: config.preco,
    async gerar(pedido, opcoes) {
      const r = await cliente.responses.create(
        {
          model: config.modelo,
          instructions: pedido.instrucoes,
          input: pedido.entrada.map(paraInput),
          tools: pedido.tools.map((t) => ({
            type: 'function' as const,
            name: t.nome,
            description: t.descricao,
            parameters: t.parametros,
            strict: false,
          })),
          store: false,
        },
        { signal: opcoes.signal },
      );
      return {
        chamadas: r.output
          .filter((o) => o.type === 'function_call')
          .map((o) => ({ callId: o.call_id, nome: o.name, argumentos: o.arguments })),
        uso: { tokensEntrada: r.usage?.input_tokens ?? 0, tokensSaida: r.usage?.output_tokens ?? 0 },
      };
    },
  };
}

function paraInput(item: ItemEntrada): ResponseInputItem {
  switch (item.tipo) {
    case 'mensagem':
      return { role: item.papel, content: item.texto };
    case 'chamada':
      return { type: 'function_call', call_id: item.callId, name: item.nome, arguments: item.argumentos };
    case 'resultado':
      return { type: 'function_call_output', call_id: item.callId, output: item.saida };
  }
}
