// Todos os casos das evals. Cada suíte fica num arquivo.
import { AGENDAMENTO, NUCLEO_AGNOSTICO, QUALIFICACAO } from './qualificacao.ts';
import { REGRAS_DURAS } from './regras-duras.ts';
import type { Caso } from '../src/tipos.ts';

export const CASOS: Caso[] = [...REGRAS_DURAS, ...QUALIFICACAO, ...AGENDAMENTO, ...NUCLEO_AGNOSTICO];
