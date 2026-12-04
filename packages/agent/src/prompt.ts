// Prompt do núcleo, em prompts/nucleo.md: igual para todos os produtos, sem citar nenhum produto,
// persona ou código. O que é do produto e da persona chega pelo contexto do turno (A14) e pelas
// tools. O núcleo é lido uma vez, na subida: sem o arquivo, o import falha e o worker não sobe.
// A versão vai para Turns e para as evals. Ela não é um nome manual: é o início do hash que o git dá
// ao arquivo (git hash-object), então muda sozinha com o texto, e
// `git log --find-object=<hash> -- packages/agent/prompts/nucleo.md` leva ao commit e ao diff.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ContextoTurno } from '@thrust/domain';
import type { ItemEntrada } from './modelo.ts';

const NUCLEO = new URL('../prompts/nucleo.md', import.meta.url);

function lerArquivo(arquivo: URL): Buffer {
  try {
    return readFileSync(arquivo);
  } catch (erro) {
    throw new Error(`prompt do núcleo não encontrado em ${arquivo.pathname}`, { cause: erro });
  }
}

export function lerNucleo(arquivo: URL = NUCLEO): string {
  const texto = lerArquivo(arquivo).toString('utf8').trim();
  if (!texto) throw new Error(`prompt do núcleo vazio em ${arquivo.pathname}`);
  return texto;
}

/** Versão do núcleo: os 7 primeiros caracteres do hash de blob do git, sobre os bytes do arquivo. */
export function versaoDoNucleo(arquivo: URL = NUCLEO): string {
  const bytes = lerArquivo(arquivo);
  const hash = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  return `nucleo@${hash.slice(0, 7)}`;
}

export const INSTRUCOES = lerNucleo();
export const PROMPT_VERSION = versaoDoNucleo();

/**
 * O contexto do turno muda a cada turno e fecha a entrada, depois do histórico: o cache de prompt
 * da OpenAI é por prefixo, então instruções e histórico continuam aproveitáveis entre turnos.
 */
export function itemContexto(contexto: ContextoTurno): ItemEntrada {
  return { tipo: 'mensagem', papel: 'developer', texto: `# Contexto do turno\n\n${JSON.stringify(contexto)}` };
}
