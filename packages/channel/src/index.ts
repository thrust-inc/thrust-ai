// Pacote channel: a interface de canal e os adaptadores. O WhatsApp entra na etapa 4.
export type { Canal } from './canal.ts';
export { criarCanalSimulador, payloadSimulador, PHONE_NUMBER_ID_SIMULADOR } from './simulador.ts';
export type { PayloadSimulador, OpcoesSimulador } from './simulador.ts';
export { assinaturaMetaValida } from './assinatura.ts';
