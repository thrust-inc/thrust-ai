// Visitas: horários, agendamento e resultado.
export {
  calcularHorarios,
  formatarNoFuso,
  instanteLocal,
  ANTECEDENCIA_VISITA_MS,
  HORIZONTE_VISITA_DIAS,
} from './horarios.ts';
export type { JanelaLocal, Bloqueio } from './horarios.ts';
export { obterJanelaVisitas, horariosLivres } from './janela.ts';
export type { JanelaVisitas } from './janela.ts';
