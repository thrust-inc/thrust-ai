// Classificação da resposta do envio à API do Zapichat. Vale o `code`, nunca a frase, que muda
// sem aviso; code que o adaptador não conhece é tratado pelo status HTTP.
import type { ResultadoEnvio } from '@thrust/domain';

type Falha = Exclude<ResultadoEnvio, { status: 'enviada' | 'incerta' }>;

/**
 * `send_failed` é falha do Zapichat, que libera a chave de idempotência; `request_in_progress` é a
 * mesma chave ainda em andamento. Os dois repetem, como 429 e 5xx.
 */
const PASSAGEIROS = new Set(['send_failed', 'request_in_progress']);

/**
 * A mesma chave com outro corpo. Acontece na repetição de uma mídia, porque a URL do arquivo é
 * assinada de novo a cada tentativa: a primeira chegou ao Zapichat, e repetir não muda o desfecho.
 */
const CHAVE_REUSADA = 'idempotency_key_reused';

export type ErroZapichat = { code: string | null; requestId: string | null };

export function lerErroZapichat(corpo: unknown): ErroZapichat {
  const erro = (corpo as { error?: { code?: unknown; request_id?: unknown } } | null)?.error;
  return {
    code: typeof erro?.code === 'string' && erro.code ? erro.code : null,
    requestId: typeof erro?.request_id === 'string' && erro.request_id ? erro.request_id : null,
  };
}

/** `retryAfter` é o cabeçalho Retry-After, em segundos. */
export function classificarErroZapichat(status: number, code: string | null, retryAfter: string | null): Falha {
  const codigoErro = code ?? `http_${status}`;
  if (status === 429 || status >= 500 || (code !== null && PASSAGEIROS.has(code))) {
    const segundos = Number(retryAfter);
    return {
      status: 'repetir',
      codigoErro,
      esperaMinimaMs: retryAfter && Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : 0,
    };
  }
  if (code === CHAVE_REUSADA) return { status: 'falhou', codigoErro: 'zapichat_chave_reusada' };
  return { status: 'falhou', codigoErro };
}
