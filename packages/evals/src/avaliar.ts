// Verificações de um caso. Os critérios da suíte do caso (regras em código e juiz) e os de estilo
// viram resultados separados, a partir da mesma conversa, cada um com a sua chamada ao juiz: uma
// falha de tom não reprova uma regra dura. Os tokens do agente ficam no primeiro resultado, para
// não contar em dobro na execução.
import type { NovoResultadoEval, TokensEval } from '@thrust/domain';
import type { Juiz } from './juiz.ts';
import type { Caso, ConversaExecutada, Regra, Verificacao } from './tipos.ts';

export const SUITE_ESTILO = 'estilo';

export type ResultadoCaso = NovoResultadoEval & { verificacoes: Verificacao[] };

type Base = { produto: string; repeticao: number };

const SEM_TOKENS: TokensEval = { entrada: 0, saida: 0, cacheLido: 0, cacheGravado: 0, entradaJuiz: 0, saidaJuiz: 0 };

export async function avaliarCaso(
  caso: Caso,
  base: Base,
  conversa: ConversaExecutada,
  juiz: Juiz,
): Promise<ResultadoCaso[]> {
  const verificar = (r: Regra): Verificacao => {
    try {
      return { criterio: r.criterio, tipo: 'regra', passou: r.verificar(conversa) };
    } catch (erro) {
      return { criterio: r.criterio, tipo: 'regra', passou: false, motivo: `a regra falhou: ${String(erro)}` };
    }
  };
  const premissa = caso.premissa ? [verificar(caso.premissa)] : [];
  const regras = premissa.every((v) => v.passou) ? [...premissa, ...caso.regras.map(verificar)] : null;
  // O juiz lê a conversa inteira, com os turnos do estado inicial marcados: eles dão o contexto e
  // não são avaliados.
  const lida = [
    ...conversa.antes.map((p) => ({ ...p, lead: `[conversa anterior, roteirizada: não avalie este turno] ${p.lead}` })),
    ...conversa.passos,
  ];
  if (!regras) return [resultado(caso.suite, premissa, conversa.tokens)];
  const daSuite = await juiz.julgar(lida, caso.juiz);
  const resultados = [
    resultado(caso.suite, [...regras, ...daSuite.verificacoes], {
      ...conversa.tokens,
      entradaJuiz: daSuite.entrada,
      saidaJuiz: daSuite.saida,
    }),
  ];
  if (caso.estilo.length) {
    const estilo = await juiz.julgar(lida, caso.estilo);
    resultados.push(
      resultado(SUITE_ESTILO, estilo.verificacoes, {
        ...SEM_TOKENS,
        entradaJuiz: estilo.entrada,
        saidaJuiz: estilo.saida,
      }),
    );
  }
  return resultados;

  function resultado(suite: string, verificacoes: Verificacao[], tokens: TokensEval): ResultadoCaso {
    return {
      suite,
      caso: caso.nome,
      ...base,
      passou: verificacoes.every((v) => v.passou),
      conversa: lida,
      verificacoes,
      estadoFinal: conversa.estado,
      tokens,
    };
  }
}

/** Erro do runner: as suítes do caso recebem o resultado reprovado, para a taxa contar a conversa. */
export function resultadosComErro(caso: Caso, base: Base, erro: string): ResultadoCaso[] {
  const suites = caso.estilo.length ? [caso.suite, SUITE_ESTILO] : [caso.suite];
  return suites.map((suite) => ({
    suite,
    caso: caso.nome,
    ...base,
    passou: false,
    conversa: [],
    verificacoes: [],
    erro,
    tokens: SEM_TOKENS,
  }));
}
