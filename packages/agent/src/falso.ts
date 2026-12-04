// Modelo falso: devolve chamadas de tool roteirizadas, sem chamar a OpenAI. Cada chamada a gerar
// consome um passo do roteiro; sem roteiro, o modelo termina sem chamar nada.
import type { Modelo, PedidoModelo, Uso } from './modelo.ts';

type Chamada = { nome: string; argumentos: Record<string, unknown> };

/** Um passo é a lista de chamadas da ida ao modelo, ou as chamadas com o texto escrito fora delas. */
export type PassoRoteiro = Chamada[] | { texto: string; chamadas: Chamada[] };

export type ModeloRoteirizado = Modelo & { readonly pedidos: PedidoModelo[] };

export function modeloRoteirizado(
  roteiro: PassoRoteiro[],
  opcoes: { nome?: string; uso?: Uso } = {},
): ModeloRoteirizado {
  const passos = [...roteiro];
  const pedidos: PedidoModelo[] = [];
  let n = 0;
  return {
    nome: opcoes.nome ?? 'modelo-falso',
    pedidos,
    async gerar(pedido) {
      pedidos.push(structuredClone(pedido));
      const proximo = passos.shift() ?? [];
      const passo = Array.isArray(proximo) ? proximo : proximo.chamadas;
      return {
        texto: Array.isArray(proximo) ? '' : proximo.texto,
        chamadas: passo.map((c) => ({ callId: `call_${++n}`, nome: c.nome, argumentos: JSON.stringify(c.argumentos) })),
        uso: opcoes.uso ?? { tokensEntrada: 0, tokensSaida: 0, tokensCacheLido: 0, tokensCacheGravado: 0 },
      };
    },
  };
}
