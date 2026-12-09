// Todos os casos das evals. Cada suíte fica num arquivo.
import { CONDUTA, REGISTRO } from './conduta.ts';
import { JOY_LAPA } from './joy-lapa.ts';
import { CURIOSIDADE, MARCACAO_REMOVIDA, REMARCACAO } from './estado-inicial.ts';
import { PERSONA } from './persona.ts';
import { AGENDAMENTO, NUCLEO_AGNOSTICO, QUALIFICACAO } from './qualificacao.ts';
import { REGRAS_DURAS } from './regras-duras.ts';
import type { Caso } from '../src/tipos.ts';

export const CASOS: Caso[] = [
  ...REGRAS_DURAS,
  ...QUALIFICACAO,
  ...AGENDAMENTO,
  ...NUCLEO_AGNOSTICO,
  ...PERSONA,
  ...MARCACAO_REMOVIDA,
  ...CURIOSIDADE,
  ...REMARCACAO,
  ...CONDUTA,
  ...REGISTRO,
  ...JOY_LAPA,
];
