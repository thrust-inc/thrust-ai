// API pública do DOMAIN. O client do Prisma não sai daqui: os apps usam estas funções.
// Cada módulo expõe o que é público no seu index.ts; o resto é interno.
export * from './base/index.ts';
export * from './fila/index.ts';
export * from './auditoria/index.ts';
export * from './limpeza/index.ts';
export * from './canal/index.ts';
export * from './entrada/index.ts';
export * from './conversas/index.ts';
export * from './saida/index.ts';
export * from './turnos/index.ts';
export * from './controle/index.ts';
export * from './catalogo/index.ts';
export * from './indicacao/index.ts';
export * from './anuncios/index.ts';
export * from './qualificacao/index.ts';
export * from './visitas/index.ts';
export * from './agendador/index.ts';
export * from './efeitos/index.ts';
export * from './portao/index.ts';
export * from './contexto/index.ts';
export * from './atendimento/index.ts';
export * from './evals/index.ts';
export * from './acesso/index.ts';
export * from './painel/index.ts';
export * from './usuarios/index.ts';
export * from './demonstracao/index.ts';
