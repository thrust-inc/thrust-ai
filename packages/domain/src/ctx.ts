// Contexto de autorização. Toda consulta a tabela com escopo exige um ctx.
export type CtxUsuario = {
  ator: 'usuario';
  userId: string;
  tenantId: string;
  permissoes: readonly string[];
};

/** Processos internos (worker, agente): enxergam tudo, e a escolha fica explícita no código. */
export type CtxInterno = { ator: 'sistema' | 'agente' };

export type Ctx = CtxUsuario | CtxInterno;

export const CTX_SISTEMA: CtxInterno = Object.freeze({ ator: 'sistema' });
export const CTX_AGENTE: CtxInterno = Object.freeze({ ator: 'agente' });
