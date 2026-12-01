// API pública do DOMAIN. O client do Prisma não sai daqui: os apps usam estas funções.
export { CTX_SISTEMA, CTX_AGENTE } from './ctx.ts';
export type { Ctx, CtxUsuario, CtxInterno } from './ctx.ts';
export { relogioDoSistema, relogioFixo } from './relogio.ts';
export type { Relogio } from './relogio.ts';
export { limparDadosSensiveis } from './limpeza.ts';
