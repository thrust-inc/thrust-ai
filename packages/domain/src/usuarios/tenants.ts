// Tenants: só a Thrust cria e vê todos. Cada tenant nasce com o papel Administrador e o
// convite da primeira pessoa, na mesma transação.
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import type { TipoDeTenant } from '../acesso/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { exigirPermissao } from '../painel/index.ts';
import {
  criarConviteNaTransacao,
  dentroDoLimiteDeConvites,
  emailValido,
  TAMANHO_MAXIMO_NOME_PESSOA,
} from './convites.ts';
import { comRecusa, erro, nomeValido, Recusa, type ErroUsuarios } from './escopo.ts';

export const TAMANHO_MAXIMO_NOME_TENANT = 120;
export const PAPEL_ADMINISTRADOR = 'Administrador';

/** O tenant da plataforma é um só e vem do seed: pela tela só se criam tenants de cliente. */
export const TIPOS_DE_CLIENTE = Object.freeze(['incorporadora', 'imobiliaria', 'corretor'] as const);
export type TipoDeCliente = (typeof TIPOS_DE_CLIENTE)[number];

export type TenantNaLista = {
  id: string;
  nome: string;
  tipo: TipoDeTenant;
  usuarios: number;
  convitesPendentes: number;
  criadoEm: Date;
};

export async function listarTenants(db: Db, ctx: CtxUsuario): Promise<TenantNaLista[]> {
  exigirPermissao(ctx, 'tenants.gerir');
  const tenants = await db.cliente(ctx).tenants.findMany({
    select: {
      id: true,
      nome: true,
      tipo: true,
      createdAt: true,
      _count: { select: { tenantUsers: true, convites: { where: { status: 'pendente' } } } },
    },
    orderBy: { nome: 'asc' },
  });
  return tenants.map((t) => ({
    id: t.id,
    nome: t.nome,
    tipo: t.tipo,
    usuarios: t._count.tenantUsers,
    convitesPendentes: t._count.convites,
    criadoEm: t.createdAt,
  }));
}

export type NovoTenant = { nome: string; tipo: string; emailAdmin: string; nomeAdmin?: string | null };

export async function criarTenant(
  db: Db,
  ctx: CtxUsuario,
  entrada: NovoTenant,
  relogio: Relogio,
): Promise<{ ok: true; tenantId: string; conviteId: string } | ErroUsuarios> {
  exigirPermissao(ctx, 'tenants.gerir');
  const nome = nomeValido(entrada.nome, TAMANHO_MAXIMO_NOME_TENANT);
  if (!nome) return erro('nome_invalido');
  const tipo = TIPOS_DE_CLIENTE.find((t) => t === entrada.tipo);
  if (!tipo) return erro('tipo_invalido');
  const email = emailValido(entrada.emailAdmin);
  if (!email) return erro('email_invalido');
  const semNome = entrada.nomeAdmin === undefined || entrada.nomeAdmin === null || entrada.nomeAdmin === '';
  const nomeAdmin = semNome ? null : nomeValido(entrada.nomeAdmin, TAMANHO_MAXIMO_NOME_PESSOA);
  if (!semNome && !nomeAdmin) return erro('nome_invalido');
  if (!(await dentroDoLimiteDeConvites(db, ctx, relogio))) return erro('limite_de_convites');
  const agora = relogio.agora();
  const datas = { createdAt: agora, updatedAt: agora };

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const repetido = await tx.tenants.findFirst({
        where: { nome: { equals: nome, mode: 'insensitive' } },
        select: { id: true },
      });
      if (repetido) throw new Recusa('nome_em_uso');

      const tenant = await tx.tenants.create({ data: { nome, tipo, ...datas } });
      const papel = await tx.roles.create({
        data: { tenantId: tenant.id, nome: PAPEL_ADMINISTRADOR, administrador: true, ...datas },
      });
      const evento = { ator: 'usuario' as const, userId: ctx.userId };
      await registrarEvento(
        tx,
        { ...evento, tipo: 'tenant_criado', entidade: 'Tenants', entidadeId: tenant.id, dados: { nome, tipo } },
        relogio,
      );
      await registrarEvento(
        tx,
        {
          ...evento,
          tipo: 'papel_criado',
          entidade: 'Roles',
          entidadeId: papel.id,
          dados: { tenantId: tenant.id, nome: PAPEL_ADMINISTRADOR, administrador: true },
        },
        relogio,
      );
      const conviteId = await criarConviteNaTransacao(
        tx,
        ctx,
        { id: tenant.id, nome, tipo },
        { email, nome: nomeAdmin, papelId: papel.id },
        relogio,
      );
      return { ok: true as const, tenantId: tenant.id, conviteId };
    }),
  );
}
