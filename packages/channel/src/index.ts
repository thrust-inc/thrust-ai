// Pacote channel: a interface de canal e os adaptadores (simulador e WhatsApp Cloud API).
export type { Canal } from './canal.ts';
export { criarCanalSimulador, payloadSimulador, PHONE_NUMBER_ID_SIMULADOR } from './simulador.ts';
export type { PayloadSimulador, OpcoesSimulador } from './simulador.ts';
export { assinaturaMetaValida } from './assinatura.ts';
export { criarCanalWhatsapp, VERSAO_GRAPH_API, TIMEOUT_ENVIO_MS } from './whatsapp/canal.ts';
export type { OpcoesWhatsapp } from './whatsapp/canal.ts';
export { classificarErro } from './whatsapp/erros.ts';
export { listarTemplatesWhatsapp } from './whatsapp/templates.ts';
export type { OpcoesListarTemplates } from './whatsapp/templates.ts';
export { criarCanalRoteado } from './roteado.ts';
export { listarAnunciosMeta, buscarAnuncioMeta } from './meta/anuncios.ts';
export type { OpcoesListarAnuncios, OpcoesBuscarAnuncio } from './meta/anuncios.ts';
export { criarEnvioEventosMeta } from './meta/eventos.ts';
export type { OpcoesEnvioEventosMeta } from './meta/eventos.ts';
