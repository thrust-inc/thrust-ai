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
export { calcularPerfil, TOOLS_DO_AGENTE } from './perfil.ts';
export type { Perfil, PerfilDoTurno, NomeTool, VisitaEmFoco } from './perfil.ts';
export { agendarVisita, alterarVisita } from './agendamento.ts';
export type { VisitaAgendada, AcaoVisita } from './agendamento.ts';
export { registrarResultadoVisita } from './resultado.ts';
export type { ArgsResultadoVisita } from './resultado.ts';
