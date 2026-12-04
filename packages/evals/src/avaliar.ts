// Verificações de um caso: as regras, em código, sobre as tools e o estado final, e os critérios do
// juiz. O caso passa só se todas passam.
import type { Juiz } from './juiz.ts';
import type { Caso, ConversaExecutada, Verificacao } from './tipos.ts';

export async function avaliar(
  caso: Caso,
  conversa: ConversaExecutada,
  juiz: Juiz,
): Promise<{ verificacoes: Verificacao[]; passou: boolean; entradaJuiz: number; saidaJuiz: number }> {
  const regras = caso.regras.map((r): Verificacao => {
    try {
      return { criterio: r.criterio, tipo: 'regra', passou: r.verificar(conversa) };
    } catch (erro) {
      return { criterio: r.criterio, tipo: 'regra', passou: false, motivo: `a regra falhou: ${String(erro)}` };
    }
  });
  const julgamento = await juiz.julgar(conversa.passos, caso.juiz);
  const verificacoes = [...regras, ...julgamento.verificacoes];
  return {
    verificacoes,
    passou: verificacoes.every((v) => v.passou),
    entradaJuiz: julgamento.entrada,
    saidaJuiz: julgamento.saida,
  };
}
