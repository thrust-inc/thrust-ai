// Permissões são constantes do código, no formato recurso.acao (schema, Permissions.chave).
// Cada uma tem um escopo: as de tenant cabem em qualquer tenant, as de plataforma só valem no
// tenant da Thrust.

/** Papel do sistema, sem tenant: o administrador do tenant da plataforma. */
export const PAPEL_ADMIN_THRUST = 'admin_thrust';

export const PERMISSOES_DE_TENANT = Object.freeze([
  'conversas.responder',
  'conversas.assumir',
  'alertas.ver',
  'usuarios.gerir',
  'papeis.gerir',
] as const);

export const PERMISSOES_DE_PLATAFORMA = Object.freeze(['tenants.gerir', 'atendimento.gerir'] as const);

export const PERMISSOES = Object.freeze([...PERMISSOES_DE_TENANT, ...PERMISSOES_DE_PLATAFORMA] as const);

export type Permissao = (typeof PERMISSOES)[number];

/** Igual ao enum TipoTenant do schema. */
export type TipoDeTenant = 'plataforma' | 'incorporadora' | 'imobiliaria' | 'corretor';

/** As permissões que um papel de um tenant deste tipo pode ter. */
export function permissoesDoTipo(tipo: TipoDeTenant): readonly Permissao[] {
  return tipo === 'plataforma' ? PERMISSOES : PERMISSOES_DE_TENANT;
}

/**
 * O que o papel de fato permite num tenant deste tipo, em ordem alfabética. O papel
 * administrador tem tudo do escopo, sem depender das linhas de Permissions. No papel comum,
 * chave fora do escopo ou fora do catálogo não vale. É a única conta de permissões: o ctx e as
 * checagens de quem pode conceder o quê passam por aqui.
 */
export function permissoesEfetivas(
  papel: { administrador: boolean; chaves: readonly string[] },
  tipo: TipoDeTenant,
): Permissao[] {
  const escopo = permissoesDoTipo(tipo);
  const efetivas = papel.administrador ? [...escopo] : escopo.filter((chave) => papel.chaves.includes(chave));
  return efetivas.sort();
}
