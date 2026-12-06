// Todos os casos das evals. Cada suíte fica num arquivo.
import { CURIOSIDADE, MARCACAO_REMOVIDA, REMARCACAO } from './estado-inicial.ts';
import { AGENDAMENTO, NUCLEO_AGNOSTICO, QUALIFICACAO } from './qualificacao.ts';
import { REGRAS_DURAS } from './regras-duras.ts';
import type { Caso } from '../src/tipos.ts';

export const CASOS: Caso[] = [
  ...REGRAS_DURAS,
  ...QUALIFICACAO,
  ...AGENDAMENTO,
  ...NUCLEO_AGNOSTICO,
  ...MARCACAO_REMOVIDA,
  ...CURIOSIDADE,
  ...REMARCACAO,
];
