// Gestão das pessoas de um tenant: quem está, com que papel, e os convites em aberto.
import type { CtxUsuario, Db, Relogio, Transacao } from '../base/index.ts';
import { encerrarSessoes, type TipoDeTenant } from '../acesso/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { ErroSemPermissao, exigirPermissao } from '../painel/index.ts';
import {
  comRecusa,
  erro,
  excede,
  papelDoTenant,
  permissoesDoPapel,
  Recusa,
  resolverTenantAlvo,
  SELECAO_DO_PAPEL,
  travarTenant,
  type ErroUsuarios,
  type TenantAlvo,
} from './escopo.ts';

export type UsuarioNaLista = {
  userId: string;
  nome: string;
  email: string;
  papel: { id: string; nome: string; administrador: boolean };
  desde: Date;
  /** É a própria pessoa que está vendo a lista. */
  voce: boolean;
};

export type ConviteNaLista = {
  id: string;
  email: string;
  nome: string | null;
  papel: { id: string; nome: string } | null;
  envios: number;
  enviadoEm: Date | null;
  expiraEm: Date | null;
  expirado: boolean;
  falhaEnvio: string | null;
  convidadoPor: string;
  criadoEm: Date;
};

export type UsuariosDoTenant = {
  ok: true;
  tenant: { id: string; nome: string; tipo: TipoDeTenant };
  usuarios: UsuarioNaLista[];
  convites: ConviteNaLista[];
};

export async function listarUsuarios(
  db: Db,
  ctx: CtxUsuario,
  tenantId: string,
  relogio: Relogio,
): Promise<UsuariosDoTenant | ErroUsuarios> {
  exigirPermissao(ctx, 'usuarios.gerir');
  const cliente = db.cliente(ctx);
  const alvo = await resolverTenantAlvo(cliente, ctx, tenantId);
  if (!alvo) return erro('nao_encontrado');
  const agora = relogio.agora();

  const vinculos = await cliente.tenantUsers.findMany({
    where: { tenantId: alvo.id },
    select: {
      createdAt: true,
      user: { select: { id: true, nome: true, email: true } },
      role: { select: { id: true, nome: true, administrador: true } },
    },
    orderBy: [{ user: { nome: 'asc' } }, { user: { email: 'asc' } }],
  });
  const convites = await cliente.convites.findMany({
    where: { tenantId: alvo.id, status: 'pendente' },
    select: {
      id: true,
      email: true,
      nome: true,
      envios: true,
      enviadoEm: true,
      expiraEm: true,
      falhaEnvio: true,
      createdAt: true,
      role: { select: { id: true, nome: true } },
      convidadoPor: { select: { nome: true } },
    },
    orderBy: { id: 'asc' },
  });

  return {
    ok: true,
    tenant: alvo,
    usuarios: vinculos.map((v) => ({
      userId: v.user.id,
      nome: v.user.nome,
      email: v.user.email,
      papel: v.role,
      desde: v.createdAt,
      voce: v.user.id === ctx.userId,
    })),
    convites: convites.map((c) => ({
      id: c.id,
      email: c.email,
      nome: c.nome,
      papel: c.role,
      envios: c.envios,
      enviadoEm: c.enviadoEm,
      expiraEm: c.expiraEm,
      expirado: c.expiraEm !== null && c.expiraEm.getTime() <= agora.getTime(),
      falhaEnvio: c.falhaEnvio,
      convidadoPor: c.convidadoPor.nome,
      criadoEm: c.createdAt,
    })),
  };
}

/**
 * O ctx foi montado antes da trava. Se quem pede perdeu o vínculo enquanto esperava (outra
 * pessoa o removeu), a ação não vale mais.
 */
async function exigirAtorAtual(tx: Transacao, ctx: CtxUsuario): Promise<void> {
  const vinculo = await tx.tenantUsers.findFirst({
    where: { userId: ctx.userId, tenantId: ctx.tenantId },
    select: { id: true },
  });
  if (!vinculo) throw new ErroSemPermissao('usuarios.gerir');
}

/** O vínculo da pessoa no tenant, já conferido: existe, não é de quem pede e não está acima dele. */
async function vinculoGerivel(tx: Transacao, ctx: CtxUsuario, alvo: TenantAlvo, userId: string) {
  await exigirAtorAtual(tx, ctx);
  if (userId === ctx.userId) throw new Recusa('proprio_usuario');
  const vinculo = await tx.tenantUsers.findFirst({
    where: { userId, tenantId: alvo.id },
    select: { id: true, role: { select: SELECAO_DO_PAPEL } },
  });
  if (!vinculo) throw new Recusa('nao_encontrado');
  if (excede(ctx, permissoesDoPapel(vinculo.role, alvo))) throw new Recusa('permissao_excedente');
  return vinculo;
}

function administradores(tx: Transacao, alvo: TenantAlvo): Promise<number> {
  return tx.tenantUsers.count({ where: { tenantId: alvo.id, role: { administrador: true } } });
}

export async function alterarPapelDoUsuario(
  db: Db,
  ctx: CtxUsuario,
  entrada: { tenantId: string; userId: string; papelId: string },
  relogio: Relogio,
): Promise<{ ok: true } | ErroUsuarios> {
  exigirPermissao(ctx, 'usuarios.gerir');
  const agora = relogio.agora();

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const alvo = await resolverTenantAlvo(tx, ctx, entrada.tenantId);
      if (!alvo) throw new Recusa('nao_encontrado');
      await travarTenant(tx, alvo.id);
      const vinculo = await vinculoGerivel(tx, ctx, alvo, entrada.userId);
      const novo = await papelDoTenant(tx, alvo, entrada.papelId);
      if (!novo) throw new Recusa('papel_invalido');
      if (excede(ctx, permissoesDoPapel(novo, alvo))) throw new Recusa('permissao_excedente');
      if (vinculo.role.administrador && !novo.administrador && (await administradores(tx, alvo)) <= 1) {
        throw new Recusa('ultimo_admin');
      }

      await tx.tenantUsers.update({ where: { id: vinculo.id }, data: { roleId: novo.id, updatedAt: agora } });
      await registrarEvento(
        tx,
        {
          tipo: 'usuario_papel_alterado',
          entidade: 'Users',
          entidadeId: entrada.userId,
          ator: 'usuario',
          userId: ctx.userId,
          dados: { tenantId: alvo.id, de: vinculo.role.id, para: novo.id },
        },
        relogio,
      );
      return { ok: true as const };
    }),
  );
}

/**
 * Tira a pessoa do tenant: apaga o vínculo, encerra as sessões e revoga os convites que ela
 * fez. A conta fica, porque o histórico de auditoria aponta para ela.
 */
export async function removerUsuario(
  db: Db,
  ctx: CtxUsuario,
  entrada: { tenantId: string; userId: string },
  relogio: Relogio,
): Promise<{ ok: true } | ErroUsuarios> {
  exigirPermissao(ctx, 'usuarios.gerir');
  const agora = relogio.agora();

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const alvo = await resolverTenantAlvo(tx, ctx, entrada.tenantId);
      if (!alvo) throw new Recusa('nao_encontrado');
      await travarTenant(tx, alvo.id);
      const vinculo = await vinculoGerivel(tx, ctx, alvo, entrada.userId);
      if (vinculo.role.administrador && (await administradores(tx, alvo)) <= 1) throw new Recusa('ultimo_admin');

      await tx.tenantUsers.delete({ where: { id: vinculo.id } });
      const sessoesEncerradas = await encerrarSessoes(tx, entrada.userId);
      const convites = await tx.convites.updateMany({
        where: { tenantId: alvo.id, convidadoPorUserId: entrada.userId, status: 'pendente' },
        data: {
          status: 'revogado',
          tokenHash: null,
          revogadoEm: agora,
          revogadoPorUserId: ctx.userId,
          updatedAt: agora,
        },
      });
      await registrarEvento(
        tx,
        {
          tipo: 'usuario_removido',
          entidade: 'Users',
          entidadeId: entrada.userId,
          ator: 'usuario',
          userId: ctx.userId,
          dados: { tenantId: alvo.id, papelId: vinculo.role.id, sessoesEncerradas, convitesRevogados: convites.count },
        },
        relogio,
      );
      return { ok: true as const };
    }),
  );
}
