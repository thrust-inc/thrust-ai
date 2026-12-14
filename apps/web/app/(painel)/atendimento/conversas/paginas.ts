// Páginas da Triagem. A página escolhida fica na URL (?pagina=), para valer também ao abrir uma conversa.

/** A página da URL. Valor ausente ou que não é um número de página vira a primeira. */
export function lerPagina(valor: string | null | undefined): number {
  const n = valor && /^\d+$/.test(valor) ? Number(valor) : 1;
  return Number.isSafeInteger(n) && n >= 1 ? n : 1;
}

/** O caminho com a página na URL. A primeira é o padrão e não aparece. */
export function comPagina(caminho: string, pagina: number): string {
  return pagina <= 1 ? caminho : `${caminho}?pagina=${pagina}`;
}
