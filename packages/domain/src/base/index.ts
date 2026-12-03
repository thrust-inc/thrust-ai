// Infraestrutura comum aos módulos. Não importa nenhum módulo de negócio.
export { criarDb, criarPool, ErroSemCtx, TABELAS_COM_ESCOPO } from './db.ts';
export type { Db, Cliente, Transacao } from './db.ts';
export { CTX_SISTEMA, CTX_AGENTE } from './ctx.ts';
export type { Ctx, CtxUsuario, CtxInterno } from './ctx.ts';
export { relogioDoSistema, relogioFixo } from './relogio.ts';
export type { Relogio } from './relogio.ts';
export { verificarBanco } from './saude.ts';
