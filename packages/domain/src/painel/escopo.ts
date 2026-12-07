// O que cada pessoa do painel pode ver e fazer. O tenant e as permissões vêm do ctx, que sai
// da sessão: nada aqui lê tenant de argumento.
import type { CtxUsuario, Db } from '../base/index.ts';
import type { Permissao } from '../acesso/index.ts';

export class ErroSemPermissao extends Error {
  readonly permissao: Permissao;
  constructor(permissao: Permissao) {
    super(`Falta a permissão ${permissao}.`);
    this.name = 'ErroSemPermissao';
    this.permissao = permissao;
  }
}

export function exigirPermissao(ctx: CtxUsuario, permissao: Permissao): void {
  if (!ctx.permissoes.includes(permissao)) throw new ErroSemPermissao(permissao);
}

/**
 * Filtro por produto para as tabelas de lead. A equipe da Thrust, no tenant da plataforma, vê
 * todos os produtos. Os outros tenants veem só o que é dos produtos deles.
 */
export async function filtroDeProduto(db: Db, ctx: CtxUsuario): Promise<{ produto?: { tenantId: string } }> {
  const tenant = await db.cliente().tenants.findUnique({ where: { id: ctx.tenantId }, select: { tipo: true } });
  return tenant?.tipo === 'plataforma' ? {} : { produto: { tenantId: ctx.tenantId } };
}

/**
 * Filtro das conversas. A equipe da Thrust vê todas. Os outros tenants veem só as conversas
 * dos leads a que têm acesso (AcessosLead).
 */
export async function filtroDeConversa(
  db: Db,
  ctx: CtxUsuario,
): Promise<{ lead?: { acessos: { some: { tenantId: string } } } }> {
  const tenant = await db.cliente().tenants.findUnique({ where: { id: ctx.tenantId }, select: { tipo: true } });
  return tenant?.tipo === 'plataforma' ? {} : { lead: { acessos: { some: { tenantId: ctx.tenantId } } } };
}
