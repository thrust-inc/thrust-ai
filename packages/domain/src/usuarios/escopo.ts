// Quem pode gerir o quê no módulo de usuários. O tenant alvo vem como argumento porque a
// Thrust gere qualquer tenant, e este arquivo é o único lugar que decide se o argumento vale.
import type { CtxUsuario, Transacao } from '../base/index.ts';
import { permissoesEfetivas, type Permissao, type TipoDeTenant } from '../acesso/index.ts';

export type CodigoErroUsuarios =
  | 'nao_encontrado'
  | 'nome_invalido'
  | 'nome_em_uso'
  | 'email_invalido'
  | 'tipo_invalido'
  | 'permissao_invalida'
  | 'permissao_excedente'
  | 'papel_invalido'
  | 'papel_protegido'
  | 'papel_em_uso'
  | 'ja_e_usuario'
  | 'email_em_outro_tenant'
  | 'limite_de_convites'
  | 'limite_de_envios'
  | 'aguarde_reenvio'
  | 'ultimo_admin'
  | 'proprio_usuario';

export type ErroUsuarios = { ok: false; codigo: CodigoErroUsuarios };

export const erro = (codigo: CodigoErroUsuarios): ErroUsuarios => ({ ok: false, codigo });

/** Desfaz a transação levando o código do erro para quem a abriu. */
export class Recusa extends Error {
  readonly codigo: CodigoErroUsuarios;
  constructor(codigo: CodigoErroUsuarios) {
    super(codigo);
    this.name = 'Recusa';
    this.codigo = codigo;
  }
}

/** Roda a transação e transforma a Recusa lançada dentro dela no resultado de erro. */
export async function comRecusa<T>(operacao: () => Promise<T>): Promise<T | ErroUsuarios> {
  try {
    return await operacao();
  } catch (e) {
    if (e instanceof Recusa) return erro(e.codigo);
    throw e;
  }
}

export type TenantAlvo = { id: string; nome: string; tipo: TipoDeTenant };

type Leitor = Pick<Transacao, 'tenants'>;

/**
 * O tenant que o usuário pode gerir. O próprio tenant sempre vale. Outro tenant só vale para
 * quem tem tenants.gerir, que só existe no tenant da plataforma. Fora disso a resposta é a
 * mesma de um tenant que não existe.
 */
export async function resolverTenantAlvo(tx: Leitor, ctx: CtxUsuario, tenantId: string): Promise<TenantAlvo | null> {
  if (tenantId !== ctx.tenantId && !ctx.permissoes.includes('tenants.gerir')) return null;
  return tx.tenants.findUnique({ where: { id: tenantId }, select: { id: true, nome: true, tipo: true } });
}

/**
 * Trava o tenant até o fim da transação. Toda mudança de papel, de vínculo ou de convite
 * começa por aqui, para duas pessoas não mexerem ao mesmo tempo no mesmo tenant.
 */
export async function travarTenant(tx: Pick<Transacao, '$queryRaw'>, tenantId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Tenants" WHERE id = ${tenantId}::uuid FOR UPDATE`;
}

export type PapelLido = {
  id: string;
  tenantId: string | null;
  nome: string;
  administrador: boolean;
  permissions: { chave: string }[];
};

export const SELECAO_DO_PAPEL = {
  id: true,
  tenantId: true,
  nome: true,
  administrador: true,
  permissions: { select: { chave: true } },
} as const;

/** Papéis que valem no tenant: os dele e, só no tenant da plataforma, os do sistema. */
export function filtroDePapeis(alvo: TenantAlvo) {
  return alvo.tipo === 'plataforma' ? { OR: [{ tenantId: alvo.id }, { tenantId: null }] } : { tenantId: alvo.id };
}

export function papelDoTenant(
  tx: Pick<Transacao, 'roles'>,
  alvo: TenantAlvo,
  papelId: string,
): Promise<PapelLido | null> {
  return tx.roles.findFirst({ where: { id: papelId, ...filtroDePapeis(alvo) }, select: SELECAO_DO_PAPEL });
}

export function permissoesDoPapel(papel: PapelLido, alvo: TenantAlvo): Permissao[] {
  return permissoesEfetivas(
    { administrador: papel.administrador, chaves: papel.permissions.map((p) => p.chave) },
    alvo.tipo,
  );
}

/** Ninguém concede, altera nem retira o que não possui. */
export function excede(ctx: CtxUsuario, permissoes: readonly string[]): boolean {
  return permissoes.some((chave) => !ctx.permissoes.includes(chave));
}

const CONTROLE = /[\u0000-\u001f\u007f]/;

/** Nome sem espaços nas pontas, ou null se estiver vazio, longo demais ou com caractere de controle. */
export function nomeValido(nome: unknown, maximo: number): string | null {
  if (typeof nome !== 'string') return null;
  const limpo = nome.trim();
  if (!limpo || limpo.length > maximo || CONTROLE.test(limpo)) return null;
  return limpo;
}
