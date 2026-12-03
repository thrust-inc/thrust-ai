export { ErroTurnoPerdido, ErroTurnoSubstituido } from './erros.ts';
export { comoDono, renovarLease, PRAZO_TURNO_MS } from './dono.ts';
export type { TurnoEmCurso, TurnoDono } from './dono.ts';
export { finalizarTurno, devolverTurno, enfileirarPendente, encerrarTurno } from './fim.ts';
export type { ResultadoTurno } from './fim.ts';
export { executarManutencao, DEVOLUCOES_MAXIMAS, PARADO_MS } from './manutencao.ts';
export { registrarToolCall } from './tool-calls.ts';
export type { NovaToolCall } from './tool-calls.ts';
