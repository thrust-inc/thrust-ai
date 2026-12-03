// Modelo falso: devolve chamadas de tool roteirizadas, sem chamar a OpenAI. Cada chamada a gerar
// consome um passo do roteiro; sem roteiro, o modelo termina sem chamar nada.
import type { Modelo, PedidoModelo, Preco, Uso } from './modelo.ts';

export type PassoRoteiro = { nome: string; argumentos: Record<string, unknown> }[];

export type ModeloRoteirizado = Modelo & { readonly pedidos: PedidoModelo[] };

export function modeloRoteirizado(
  roteiro: PassoRoteiro[],
  opcoes: { nome?: string; preco?: Preco; uso?: Uso } = {},
): ModeloRoteirizado {
  const passos = [...roteiro];
  const pedidos: PedidoModelo[] = [];
  let n = 0;
  return {
    nome: opcoes.nome ?? 'modelo-falso',
    preco: opcoes.preco ?? { entradaPorMilhaoUsd: 0, saidaPorMilhaoUsd: 0 },
    pedidos,
    async gerar(pedido) {
      pedidos.push(structuredClone(pedido));
      const passo = passos.shift() ?? [];
      return {
        chamadas: passo.map((c) => ({ callId: `call_${++n}`, nome: c.nome, argumentos: JSON.stringify(c.argumentos) })),
        uso: opcoes.uso ?? { tokensEntrada: 0, tokensSaida: 0 },
      };
    },
  };
}
