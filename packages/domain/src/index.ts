// API pública do DOMAIN. O client do Prisma não sai daqui: os apps usam estas funções.
export { criarDb, criarPool, ErroSemCtx, TABELAS_COM_ESCOPO } from './db.ts';
export type { Db, Cliente } from './db.ts';
export { CTX_SISTEMA, CTX_AGENTE } from './ctx.ts';
export type { Ctx, CtxUsuario, CtxInterno } from './ctx.ts';
export { relogioDoSistema, relogioFixo } from './relogio.ts';
export type { Relogio } from './relogio.ts';
export {
  enfileirar,
  pegarTurnPendente,
  pegarMensagemPendente,
  PRIORIDADE,
  LEASE_TURN_MS,
  LEASE_MENSAGEM_MS,
} from './fila.ts';
export type { OpcoesJob } from './fila.ts';
export { registrarEvento } from './auditoria.ts';
export type { NovoEvento } from './auditoria.ts';
export { limparDadosSensiveis } from './limpeza.ts';
export { verificarBanco } from './saude.ts';
