// Classificação da resposta do envio à Graph API: o que repete, o que é definitivo e o que fica
// sem resposta. A contagem das tentativas e a espera entre elas são da SAÍDA.
import type { ResultadoEnvio } from '@thrust/domain';

/** Limite por par de números: 1 mensagem a cada 6 s para o mesmo lead. */
const ERRO_PAR_DE_NUMEROS = 131056;
export const ESPERA_PAR_DE_NUMEROS_MS = 6000;

/**
 * Erros passageiros da Meta: vazão do número (130429) e limite por par de números (131056).
 * Fora deles, repete o que vier com HTTP 429 ou 5xx. O resto é definitivo, inclusive o 131049:
 * a Meta manda esperar pelo menos 24 h, e a mensagem já teria perdido o sentido (C9).
 */
const PASSAGEIROS = new Set([130429, ERRO_PAR_DE_NUMEROS]);

type Falha = Exclude<ResultadoEnvio, { status: 'enviada' | 'incerta' }>;

export function classificarErro(status: number, corpo: unknown): Falha {
  const erro = (corpo as { error?: { code?: unknown } } | null)?.error;
  const code = typeof erro?.code === 'number' ? erro.code : null;
  const codigoErro = code === null ? `http_${status}` : String(code);
  if (status === 429 || status >= 500 || (code !== null && PASSAGEIROS.has(code))) {
    return {
      status: 'repetir',
      codigoErro,
      esperaMinimaMs: code === ERRO_PAR_DE_NUMEROS ? ESPERA_PAR_DE_NUMEROS_MS : 0,
    };
  }
  return { status: 'falhou', codigoErro };
}
