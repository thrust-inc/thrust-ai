// Prompt do núcleo, em prompts/nucleo.md: igual para todos os produtos, sem citar nenhum produto,
// persona ou código. O que é do produto e da persona chega pelo contexto do turno (A14) e pelas
// tools. A versão vai para Turns, para as evals; mude-a a cada alteração do texto.
// O núcleo é lido uma vez, na subida: sem o arquivo, o import falha e o worker não sobe.
import { readFileSync } from 'node:fs';
import type { ContextoTurno } from '@thrust/domain';
import type { ItemEntrada } from './modelo.ts';

export const PROMPT_VERSION = 'nucleo-v1';

const NUCLEO = new URL('../prompts/nucleo.md', import.meta.url);

export function lerNucleo(arquivo: URL = NUCLEO): string {
  let texto: string;
  try {
    texto = readFileSync(arquivo, 'utf8').trim();
  } catch (erro) {
    throw new Error(`prompt do núcleo não encontrado em ${arquivo.pathname}`, { cause: erro });
  }
  if (!texto) throw new Error(`prompt do núcleo vazio em ${arquivo.pathname}`);
  return texto;
}

export const INSTRUCOES = lerNucleo();

/**
 * O contexto do turno muda a cada turno e fecha a entrada, depois do histórico: o cache de prompt
 * da OpenAI é por prefixo, então instruções e histórico continuam aproveitáveis entre turnos.
 */
export function itemContexto(contexto: ContextoTurno): ItemEntrada {
  return { tipo: 'mensagem', papel: 'developer', texto: `# Contexto do turno\n\n${JSON.stringify(contexto)}` };
}
