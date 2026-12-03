// Opt-out por palavra-chave (B7). Só a mensagem inteira conta: dentro de uma frase, o agente decide.

const PALAVRAS_CHAVE = new Set(['parar', 'sair', 'pare', 'cancelar inscricao']);

/** Caixa baixa, sem acento, sem pontuação e com os espaços normalizados. */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function ehPalavraChaveOptOut(texto: string): boolean {
  return PALAVRAS_CHAVE.has(normalizar(texto));
}

/** Com o pedido pendente, confirmam "sim" ou uma das palavras-chave. */
export function ehConfirmacaoOptOut(texto: string): boolean {
  const t = normalizar(texto);
  return t === 'sim' || PALAVRAS_CHAVE.has(t);
}
