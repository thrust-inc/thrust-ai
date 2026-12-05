// Permissões são constantes do código, no formato recurso.acao (schema, Permissions.chave).
// O seed grava todas no papel admin_thrust (plano, B1).

/** Papel do sistema, sem tenant, que recebe todas as permissões na etapa 5. */
export const PAPEL_ADMIN_THRUST = 'admin_thrust';

// Só as chaves que o plano cita (B1). As demais vêm da spec, seção "Acesso e permissões",
// e entram aqui quando a tela que as usa for escrita.
export const PERMISSOES = Object.freeze(['conversas.responder', 'conversas.assumir', 'alertas.ver'] as const);

export type Permissao = (typeof PERMISSOES)[number];
