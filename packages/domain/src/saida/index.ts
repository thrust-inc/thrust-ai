export { validarEnvio, iniciativaDoTrigger, JANELA_MS } from './validar.ts';
export type { EstadoEnvio, Iniciativa, ResultadoValidacao } from './validar.ts';
export { enfileirarEnvio } from './fila.ts';
export { enviarMensagem, esperaDaRepeticao, TENTATIVAS_MAXIMAS } from './enviar.ts';
export { reconciliarIncertas, PRAZO_RECONCILIACAO_MS, ERRO_SEM_CONFIRMACAO } from './reconciliar.ts';
export type { OpcoesEnvio } from './enviar.ts';
