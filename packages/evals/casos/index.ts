// Todos os casos das evals. Cada suíte fica num arquivo.
// As evals estão suspensas durante a reforma dos modelos de atendimento: as da conduta antiga saíram
// com ela, e as novas serão desenhadas depois. A suíte mcmv fica como referência do que o atendimento
// MCMV precisa cumprir.
import { MCMV } from './mcmv.ts';
import type { Caso } from '../src/tipos.ts';

export const CASOS: Caso[] = [...MCMV];
