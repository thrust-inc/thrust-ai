// Adaptador do Resend: envia o e-mail pela API HTTP e classifica a resposta.
import type { EmailSaida, ResultadoEmail } from '@thrust/domain';

/** Sem resposta nesse tempo, a fila tenta de novo. */
export const TIMEOUT_EMAIL_MS = 15_000;

export type OpcoesResend = {
  /** Chave da API, restrita a envio. */
  apiKey: string;
  /** Remetente num domínio verificado no Resend, como "Thrust <convites@mail.exemplo.com>". */
  remetente: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

type Falha = Exclude<ResultadoEmail, { status: 'enviada' }>;

/**
 * 429 e 5xx são passageiros. O resto é definitivo: endereço recusado, chave errada, domínio
 * não verificado. O código é o nome do erro do Resend, ou o status HTTP quando não há corpo.
 */
export function classificarErro(status: number, corpo: unknown, retryAfter: string | null): Falha {
  const nome = (corpo as { name?: unknown } | null)?.name;
  const codigoErro = typeof nome === 'string' && nome ? nome : `http_${status}`;
  if (status === 429 || status >= 500) {
    const segundos = Number(retryAfter);
    return retryAfter && Number.isFinite(segundos) && segundos > 0
      ? { status: 'repetir', codigoErro, esperaMinimaMs: segundos * 1000 }
      : { status: 'repetir', codigoErro };
  }
  return { status: 'falhou', codigoErro };
}

export function criarEmailResend(opcoes: OpcoesResend): EmailSaida {
  if (!opcoes.apiKey) throw new Error('chave da API do Resend não definida');
  if (!opcoes.remetente) throw new Error('remetente do e-mail não definido');
  const buscar = opcoes.fetch ?? fetch;
  const url = `${opcoes.baseUrl ?? 'https://api.resend.com'}/emails`;
  const timeoutMs = opcoes.timeoutMs ?? TIMEOUT_EMAIL_MS;

  return {
    async enviar(mensagem) {
      let resposta: Response;
      try {
        resposta = await buscar(url, {
          method: 'POST',
          // O Resend recusa com 403 a requisição sem User-Agent.
          headers: {
            authorization: `Bearer ${opcoes.apiKey}`,
            'content-type': 'application/json',
            'user-agent': 'painel-convites/1.0',
          },
          // Só o necessário: sem tags, sem anexos e sem nada que peça rastreamento.
          body: JSON.stringify({
            from: opcoes.remetente,
            to: [mensagem.para],
            subject: mensagem.assunto,
            text: mensagem.texto,
            html: mensagem.html,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        // Timeout ou conexão caída. Repetir pode mandar o e-mail duas vezes, o que não faz mal.
        return { status: 'repetir', codigoErro: 'sem_resposta' };
      }
      const corpo: unknown = await resposta.json().catch(() => null);
      if (!resposta.ok) return classificarErro(resposta.status, corpo, resposta.headers.get('retry-after'));
      const id = (corpo as { id?: unknown } | null)?.id;
      return typeof id === 'string' && id
        ? { status: 'enviada', id }
        : { status: 'repetir', codigoErro: 'resposta_sem_id' };
    },
  };
}
