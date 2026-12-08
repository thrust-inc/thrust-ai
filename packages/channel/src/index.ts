// Pacote channel: a interface de canal e os adaptadores (simulador e WhatsApp Cloud API).
export type { Canal } from './canal.ts';
export { criarCanalSimulador, payloadSimulador, PHONE_NUMBER_ID_SIMULADOR } from './simulador.ts';
export type { PayloadSimulador, OpcoesSimulador } from './simulador.ts';
export { assinaturaMetaValida } from './assinatura.ts';
export { criarCanalWhatsapp, VERSAO_GRAPH_API, TIMEOUT_ENVIO_MS } from './whatsapp/canal.ts';
export type { OpcoesWhatsapp } from './whatsapp/canal.ts';
export { classificarErro } from './whatsapp/erros.ts';
export { lerEventosWhatsapp } from './whatsapp/leitura.ts';
export { listarTemplatesWhatsapp } from './whatsapp/templates.ts';
export type { OpcoesListarTemplates } from './whatsapp/templates.ts';
export { criarCanalRoteado } from './roteado.ts';
// Zapichat: canal provisório, até a Thrust ter credenciais próprias na Meta. Sai com a pasta.
export { assinaturaZapichatValida } from './zapichat/assinatura.ts';
export { lerEventosZapichat } from './zapichat/leitura.ts';
export { criarCanalZapichat, TIMEOUT_ZAPICHAT_MS } from './zapichat/canal.ts';
export type { OpcoesZapichat } from './zapichat/canal.ts';
export { classificarErroZapichat } from './zapichat/erros.ts';
export { listarTemplatesZapichat } from './zapichat/templates.ts';
export type { OpcoesListarTemplatesZapichat } from './zapichat/templates.ts';
