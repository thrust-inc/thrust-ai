// Assuntos reservados do produto: o que o agente precisa saber para conduzir a conversa e não
// pode dizer ao lead. O agente recebe o que saber e o que dizer no lugar; os termos vetados ficam
// com o sistema, que recusa a mensagem ao lead que traz um deles.
import type { Cliente, Transacao } from '../base/index.ts';

export type AssuntoReservado = {
  assunto: string;
  /** O que o agente precisa saber, sem números. */
  saber: string;
  /** O que dizer ao lead quando ele pergunta do assunto. */
  dizer: string;
  /** Palavras que denunciam o assunto. Valem inteiras, sem diferenciar maiúsculas nem acentos. */
  termos: string[];
};

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function acharTermoReservado(
  assuntos: AssuntoReservado[],
  texto: string,
): { assunto: AssuntoReservado; termo: string } | null {
  const alvo = ` ${normalizar(texto)} `;
  for (const assunto of assuntos) {
    const termo = assunto.termos.find((t) => normalizar(t) && alvo.includes(` ${normalizar(t)} `));
    if (termo) return { assunto, termo };
  }
  return null;
}

/** O termo reservado do produto que o texto traz, se houver. */
export async function conferirAssuntosReservados(db: Cliente | Transacao, produtoId: string, texto: string) {
  const produto = await db.produtos.findUnique({ where: { id: produtoId }, select: { assuntosReservados: true } });
  return acharTermoReservado((produto?.assuntosReservados ?? []) as AssuntoReservado[], texto);
}
