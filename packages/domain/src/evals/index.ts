// Resultados das evals do agente (plano, seção Evals): gravados pelo runner em packages/evals.
export {
  iniciarExecucaoEval,
  registrarResultadoEval,
  finalizarExecucaoEval,
  ultimasExecucoesEval,
  execucaoEvalComAnterior,
} from './resultados.ts';
export type { NovaExecucaoEval, NovoResultadoEval, TokensEval, ExecucaoEval, ResultadoEval } from './resultados.ts';
