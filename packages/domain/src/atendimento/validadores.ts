// Validadores de saída do modelo de atendimento: conferem o texto que vai ao lead antes do envio,
// no padrão da recusa por assunto reservado. A recusa volta ao agente com o que reescrever.
import type { ValidadoresDeSaida } from './definicao.ts';

export interface RecusaDoModelo {
  ok: false;
  codigo: 'fora_do_modelo';
  orientacao: string;
}

const segmentador = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });
/** Um grafema é emoji quando tem um pictograma: dígito, # e * sozinhos não contam. */
const EMOJI = /\p{Extended_Pictographic}/u;

export function contarEmojis(texto: string): number {
  let n = 0;
  for (const { segment } of segmentador.segment(texto)) if (EMOJI.test(segment)) n++;
  return n;
}

const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * A palavra aparece inteira no texto, em qualquer gênero e número: "marcado" pega "marcada" e
 * "marcados", e não pega "marcação" nem "marcar".
 */
function citaPalavra(texto: string, palavra: string): boolean {
  const base = semAcento(palavra).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flexoes = /[oa]$/.test(base) ? `${base.slice(0, -1)}[oa]s?` : `${base}s?`;
  return new RegExp(`(?<![\\p{L}\\d])${flexoes}(?![\\p{L}\\d])`, 'u').test(semAcento(texto));
}

/** Vazio = o texto pode ir. A primeira regra quebrada volta como recusa. */
export function validarTextoDoModelo(validadores: ValidadoresDeSaida, texto: string): RecusaDoModelo | null {
  const proibida = validadores.palavrasProibidas.find((p) => citaPalavra(texto, p));
  if (proibida) {
    return {
      ok: false,
      codigo: 'fora_do_modelo',
      orientacao: `A mensagem não foi enviada: neste atendimento você não escreve "${proibida}". Reescreva sem essa palavra e sem afirmar o que ela afirma, e envie de novo.`,
    };
  }
  const maximo = validadores.maximoEmojis;
  if (maximo !== null && contarEmojis(texto) > maximo) {
    return {
      ok: false,
      codigo: 'fora_do_modelo',
      orientacao: `A mensagem não foi enviada: use no máximo ${maximo} emoji por mensagem. Reescreva e envie de novo.`,
    };
  }
  return null;
}
