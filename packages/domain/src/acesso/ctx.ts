// Do usuário autenticado ao ctx de autorização. O tenant e as permissões saem do vínculo
// gravado em TenantUsers, nunca do que a requisição envia.
import type { CtxUsuario, Db } from '../base/index.ts';
import { permissoesEfetivas } from './permissoes.ts';

/** O usuário entrou, mas não está ligado a nenhum tenant: não recebe ctx. */
export class ErroSemVinculo extends Error {
  readonly userId: string;
  constructor(userId: string) {
    super(`Usuário ${userId} sem vínculo com tenant.`);
    this.name = 'ErroSemVinculo';
    this.userId = userId;
  }
}

/** Mais de um tenant para o mesmo usuário. A escolha do tenant ativo é da etapa 6. */
export class ErroVinculoAmbiguo extends Error {
  readonly userId: string;
  constructor(userId: string) {
    super(`Usuário ${userId} com mais de um tenant; a escolha do tenant ativo ainda não existe.`);
    this.name = 'ErroVinculoAmbiguo';
    this.userId = userId;
  }
}

export async function resolverCtxUsuario(db: Db, userId: string): Promise<CtxUsuario> {
  const vinculos = await db.cliente().tenantUsers.findMany({
    where: { userId },
    select: {
      tenantId: true,
      tenant: { select: { tipo: true } },
      role: { select: { administrador: true, permissions: { select: { chave: true } } } },
    },
    take: 2,
  });
  const [vinculo, outro] = vinculos;
  if (!vinculo) throw new ErroSemVinculo(userId);
  if (outro) throw new ErroVinculoAmbiguo(userId);
  const permissoes = permissoesEfetivas(
    { administrador: vinculo.role.administrador, chaves: vinculo.role.permissions.map((p) => p.chave) },
    vinculo.tenant.tipo,
  );
  return Object.freeze({
    ator: 'usuario' as const,
    userId,
    tenantId: vinculo.tenantId,
    permissoes: Object.freeze(permissoes),
  });
}
