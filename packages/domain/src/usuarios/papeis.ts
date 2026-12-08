// Papéis editáveis por tenant. O papel administrador e os papéis do sistema são protegidos.
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import { permissoesDoTipo, type Permissao } from '../acesso/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { exigirPermissao } from '../painel/index.ts';
import {
  comRecusa,
  erro,
  excede,
  filtroDePapeis,
  nomeValido,
  papelDoTenant,
  permissoesDoPapel,
  Recusa,
  resolverTenantAlvo,
  SELECAO_DO_PAPEL,
  travarTenant,
  type ErroUsuarios,
  type TenantAlvo,
} from './escopo.ts';

export const TAMANHO_MAXIMO_NOME_PAPEL = 60;

export type PapelNaLista = {
  id: string;
  nome: string;
  administrador: boolean;
  /** Papel do sistema ou administrador: não se altera nem se remove. */
  protegido: boolean;
  permissoes: Permissao[];
  usuarios: number;
};

export type PapeisDoTenant = {
  ok: true;
  /** As permissões que um papel deste tenant pode ter. */
  disponiveis: Permissao[];
  papeis: PapelNaLista[];
};

/** Quem gere usuários também vê os papéis, para escolher um no convite. */
export async function listarPapeis(db: Db, ctx: CtxUsuario, tenantId: string): Promise<PapeisDoTenant | ErroUsuarios> {
  if (!ctx.permissoes.includes('usuarios.gerir')) exigirPermissao(ctx, 'papeis.gerir');
  const cliente = db.cliente(ctx);
  const alvo = await resolverTenantAlvo(cliente, ctx, tenantId);
  if (!alvo) return erro('nao_encontrado');

  const papeis = await cliente.roles.findMany({
    where: filtroDePapeis(alvo),
    select: { ...SELECAO_DO_PAPEL, _count: { select: { tenantUsers: { where: { tenantId: alvo.id } } } } },
    orderBy: [{ administrador: 'desc' }, { nome: 'asc' }],
  });
  return {
    ok: true,
    disponiveis: [...permissoesDoTipo(alvo.tipo)].sort(),
    papeis: papeis.map((p) => ({
      id: p.id,
      nome: p.nome,
      administrador: p.administrador,
      protegido: p.administrador || p.tenantId === null,
      permissoes: permissoesDoPapel(p, alvo),
      usuarios: p._count.tenantUsers,
    })),
  };
}

type EntradaPapel = { tenantId: string; nome: string; permissoes: readonly string[] };

/** As permissões pedidas, sem repetição, ou a recusa: fora do escopo do tenant ou acima de quem pede. */
function permissoesPedidas(ctx: CtxUsuario, alvo: TenantAlvo, pedidas: readonly string[]): Permissao[] {
  if (!Array.isArray(pedidas) || pedidas.some((chave) => typeof chave !== 'string'))
    throw new Recusa('permissao_invalida');
  const escopo = permissoesDoTipo(alvo.tipo);
  const unicas = [...new Set(pedidas)];
  if (unicas.some((chave) => !(escopo as readonly string[]).includes(chave))) throw new Recusa('permissao_invalida');
  if (excede(ctx, unicas)) throw new Recusa('permissao_excedente');
  return unicas as Permissao[];
}

async function nomeLivre(
  tx: Parameters<typeof papelDoTenant>[0],
  alvo: TenantAlvo,
  nome: string,
  ignorarId?: string,
): Promise<boolean> {
  const outro = await tx.roles.findFirst({
    where: { ...filtroDePapeis(alvo), nome: { equals: nome, mode: 'insensitive' }, NOT: { id: ignorarId } },
    select: { id: true },
  });
  return !outro;
}

export async function criarPapel(
  db: Db,
  ctx: CtxUsuario,
  entrada: EntradaPapel,
  relogio: Relogio,
): Promise<{ ok: true; papelId: string } | ErroUsuarios> {
  exigirPermissao(ctx, 'papeis.gerir');
  const nome = nomeValido(entrada.nome, TAMANHO_MAXIMO_NOME_PAPEL);
  const agora = relogio.agora();
  const datas = { createdAt: agora, updatedAt: agora };

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const alvo = await resolverTenantAlvo(tx, ctx, entrada.tenantId);
      if (!alvo) throw new Recusa('nao_encontrado');
      if (!nome) throw new Recusa('nome_invalido');
      const permissoes = permissoesPedidas(ctx, alvo, entrada.permissoes);
      await travarTenant(tx, alvo.id);
      if (!(await nomeLivre(tx, alvo, nome))) throw new Recusa('nome_em_uso');

      const papel = await tx.roles.create({
        data: {
          tenantId: alvo.id,
          nome,
          ...datas,
          permissions: { create: permissoes.map((chave) => ({ chave, ...datas })) },
        },
      });
      await registrarEvento(
        tx,
        {
          tipo: 'papel_criado',
          entidade: 'Roles',
          entidadeId: papel.id,
          ator: 'usuario',
          userId: ctx.userId,
          dados: { tenantId: alvo.id, nome, permissoes: [...permissoes].sort() },
        },
        relogio,
      );
      return { ok: true as const, papelId: papel.id };
    }),
  );
}

export async function alterarPapel(
  db: Db,
  ctx: CtxUsuario,
  entrada: EntradaPapel & { papelId: string },
  relogio: Relogio,
): Promise<{ ok: true } | ErroUsuarios> {
  exigirPermissao(ctx, 'papeis.gerir');
  const nome = nomeValido(entrada.nome, TAMANHO_MAXIMO_NOME_PAPEL);
  const agora = relogio.agora();

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const alvo = await resolverTenantAlvo(tx, ctx, entrada.tenantId);
      if (!alvo) throw new Recusa('nao_encontrado');
      await travarTenant(tx, alvo.id);
      const papel = await papelDoTenant(tx, alvo, entrada.papelId);
      if (!papel) throw new Recusa('nao_encontrado');
      if (papel.administrador || papel.tenantId === null) throw new Recusa('papel_protegido');
      const antes = permissoesDoPapel(papel, alvo);
      if (excede(ctx, antes)) throw new Recusa('permissao_excedente');
      if (!nome) throw new Recusa('nome_invalido');
      const depois = permissoesPedidas(ctx, alvo, entrada.permissoes);
      if (!(await nomeLivre(tx, alvo, nome, papel.id))) throw new Recusa('nome_em_uso');

      await tx.roles.update({ where: { id: papel.id }, data: { nome, updatedAt: agora } });
      await tx.permissions.deleteMany({ where: { roleId: papel.id, chave: { notIn: depois } } });
      await tx.permissions.createMany({
        data: depois.map((chave) => ({ roleId: papel.id, chave, createdAt: agora, updatedAt: agora })),
        skipDuplicates: true,
      });
      await registrarEvento(
        tx,
        {
          tipo: 'papel_alterado',
          entidade: 'Roles',
          entidadeId: papel.id,
          ator: 'usuario',
          userId: ctx.userId,
          dados: {
            tenantId: alvo.id,
            nome,
            adicionadas: depois.filter((chave) => !antes.includes(chave)).sort(),
            removidas: antes.filter((chave) => !depois.includes(chave)).sort(),
          },
        },
        relogio,
      );
      return { ok: true as const };
    }),
  );
}

export async function removerPapel(
  db: Db,
  ctx: CtxUsuario,
  entrada: { tenantId: string; papelId: string },
  relogio: Relogio,
): Promise<{ ok: true } | ErroUsuarios> {
  exigirPermissao(ctx, 'papeis.gerir');

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const alvo = await resolverTenantAlvo(tx, ctx, entrada.tenantId);
      if (!alvo) throw new Recusa('nao_encontrado');
      await travarTenant(tx, alvo.id);
      const papel = await papelDoTenant(tx, alvo, entrada.papelId);
      if (!papel) throw new Recusa('nao_encontrado');
      if (papel.administrador || papel.tenantId === null) throw new Recusa('papel_protegido');
      if (excede(ctx, permissoesDoPapel(papel, alvo))) throw new Recusa('permissao_excedente');
      const vinculos = await tx.tenantUsers.count({ where: { roleId: papel.id } });
      const convites = await tx.convites.count({ where: { roleId: papel.id, status: 'pendente' } });
      if (vinculos + convites > 0) throw new Recusa('papel_em_uso');

      await tx.roles.delete({ where: { id: papel.id } });
      await registrarEvento(
        tx,
        {
          tipo: 'papel_removido',
          entidade: 'Roles',
          entidadeId: papel.id,
          ator: 'usuario',
          userId: ctx.userId,
          dados: { tenantId: alvo.id, nome: papel.nome },
        },
        relogio,
      );
      return { ok: true as const };
    }),
  );
}
