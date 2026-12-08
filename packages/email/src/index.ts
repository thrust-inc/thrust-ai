// Adaptadores da porta de e-mail do DOMAIN (EmailSaida).
export { criarEmailResend, classificarErro, TIMEOUT_EMAIL_MS } from './resend.ts';
export type { OpcoesResend } from './resend.ts';
export { criarEmailSimulador, criarEmailDesligado } from './simulador.ts';
export type { EmailSimulador } from './simulador.ts';
