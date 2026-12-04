// Modelo da OpenAI pela Responses API. O SDK repete sozinho erro de conexão, timeout, 429 e 5xx
// (maxRetries 3, timeout 30 s, conforme a spec; os padrões do SDK são 2 e 10 minutos).
import OpenAI from 'openai';
import type { ResponseInputItem, ResponseOutputItem, ResponseUsage } from 'openai/resources/responses/responses';
import type { ItemEntrada, Modelo, Uso } from './modelo.ts';

export type ConfigOpenAI = { apiKey: string; modelo: string };

export function criarModeloOpenAI(config: ConfigOpenAI): Modelo {
  const cliente = new OpenAI({ apiKey: config.apiKey, maxRetries: 3, timeout: 30_000 });
  return {
    nome: config.modelo,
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
        texto: textoDaResposta(r.output),
        uso: usoDaResposta(r.usage),
      };
    },
  };
}

/** O texto das mensagens da resposta: o que o modelo escreveu fora das tools (A27). */
export function textoDaResposta(output: ResponseOutputItem[]): string {
  return output
    .flatMap((o) => (o.type === 'message' ? o.content : []))
    .flatMap((c) => (c.type === 'output_text' ? [c.text] : []))
    .join('\n')
    .trim();
}

/**
 * A OpenAI conta os tokens lidos e gravados no cache dentro de input_tokens, e o raciocínio dentro
 * de output_tokens. A gravação no cache usa o tempo de vida padrão, de 30 minutos: o de 12 horas
 * tem outro preço, e pedir esse tempo exigiria separar os gravados por tempo de vida.
 */
export function usoDaResposta(usage: ResponseUsage | undefined): Uso {
  return {
    tokensEntrada: usage?.input_tokens ?? 0,
    tokensSaida: usage?.output_tokens ?? 0,
    tokensCacheLido: usage?.input_tokens_details?.cached_tokens ?? 0,
    tokensCacheGravado: usage?.input_tokens_details?.cache_write_tokens ?? 0,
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
