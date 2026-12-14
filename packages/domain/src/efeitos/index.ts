// Efeitos de receber, qualificar, agendar e transferir: evento da Meta, acesso do tenant e aviso à equipe.
export {
  marcarConversaReal,
  registrarEventoMeta,
  concederAcesso,
  notificarEquipe,
  MOMENTOS_META,
  TENTATIVAS_ENVIO_EVENTO,
} from './efeitos.ts';
export type { MomentoMeta } from './efeitos.ts';
export { enviarEventoMeta, IDADE_MAXIMA_EVENTO_MS } from './envio.ts';
export type {
  DepsEnvioEventoMeta,
  EnvioEventosMeta,
  EventoMetaParaEnvio,
  MotivoNaoEnviavel,
  ResultadoEnvioEventoMeta,
} from './envio.ts';
