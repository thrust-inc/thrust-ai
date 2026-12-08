// Convites: quem gere usuários chama a pessoa pelo e-mail. Aqui só se cria a linha e se põe o
// envio na fila, na mesma transação. O token do link nasce no worker (envio.ts), e o usuário
// só passa a existir quando o convite é aceito (aceite.ts).
import type { CtxUsuario, Db, Relogio, Transacao } from '../base/index.ts';
import { consumirLimite, normalizarEmail } from '../acesso/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { enfileirar } from '../fila/index.ts';
import { exigirPermissao } from '../painel/index.ts';
import {
  comRecusa,
  erro,
  excede,
  nomeValido,
  papelDoTenant,
  permissoesDoPapel,
  Recusa,
  resolverTenantAlvo,
  travarTenant,
  type ErroUsuarios,
  type TenantAlvo,
} from './escopo.ts';

export const TASK_ENVIAR_CONVITE = 'enviarConvite';
export const VALIDADE_DO_CONVITE_MS = 72 * 3_600_000;
/** Envios de um mesmo convite, somando o primeiro e os reenvios. */
export const MAXIMO_DE_ENVIOS = 5;
export const ESPERA_ENTRE_ENVIOS_MS = 60_000;
export const CONVITES_POR_HORA = 30;
export const TAMANHO_MAXIMO_NOME_PESSOA = 120;

const FORMATO_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** E-mail normalizado, ou null se não tiver formato de e-mail. */
export function emailValido(email: unknown): string | null {
  if (typeof email !== 'string') return null;
  const limpo = normalizarEmail(email);
  return limpo.length <= 254 && FORMATO_EMAIL.test(limpo) ? limpo : null;
}

function enfileirarEnvio(tx: Transacao, conviteId: string): Promise<void> {
  // A chave faz um pedido novo substituir o que ainda está na fila: nunca há dois envios pendentes.
  return enfileirar(
    tx,
    TASK_ENVIAR_CONVITE,
    { conviteId },
    { jobKey: `convite:${conviteId}`, jobKeyMode: 'replace', maxAttempts: 5 },
  );
}

function exigirIntervalo(convite: { envios: number; enviadoEm: Date | null }, agora: Date): void {
  if (convite.envios >= MAXIMO_DE_ENVIOS) throw new Recusa('limite_de_envios');
  if (convite.enviadoEm && agora.getTime() - convite.enviadoEm.getTime() < ESPERA_ENTRE_ENVIOS_MS) {
    throw new Recusa('aguarde_reenvio');
  }
}

/**
 * Ninguém mexe num convite para um papel que tem mais do que a própria pessoa: nem para
 * rebaixar, nem para revogar. Convite que ficou sem papel pode ser mexido por quem gere usuários.
 */
async function exigirConviteAoAlcance(
  tx: Transacao,
  ctx: CtxUsuario,
  alvo: TenantAlvo,
  papelId: string | null,
): Promise<void> {
  const papel = papelId ? await papelDoTenant(tx, alvo, papelId) : null;
  if (papel && excede(ctx, permissoesDoPapel(papel, alvo))) throw new Recusa('permissao_excedente');
}

export type NovoConvite = { email: string; nome: string | null; papelId: string };

/**
 * Cria o convite dentro da transação de quem chama, com o tenant já travado. O e-mail e o nome
 * chegam validados. Devolve o id do convite, novo ou reaproveitado.
 */
export async function criarConviteNaTransacao(
  tx: Transacao,
  ctx: CtxUsuario,
  alvo: TenantAlvo,
  novo: NovoConvite,
  relogio: Relogio,
): Promise<string> {
  const agora = relogio.agora();
  const papel = await papelDoTenant(tx, alvo, novo.papelId);
  if (!papel) throw new Recusa('papel_invalido');
  // A conta é das permissões efetivas: o papel administrador não tem linhas em Permissions.
  if (excede(ctx, permissoesDoPapel(papel, alvo))) throw new Recusa('permissao_excedente');

  const usuario = await tx.users.findUnique({
    where: { email: novo.email },
    select: { tenantUsers: { select: { tenantId: true } } },
  });
  const vinculos = usuario?.tenantUsers ?? [];
  if (vinculos.some((v) => v.tenantId === alvo.id)) throw new Recusa('ja_e_usuario');
  // Só a Thrust fica sabendo que o e-mail é de outro tenant. Para o admin do tenant o convite
  // é criado como qualquer outro, e o worker não envia: a resposta não revela quem existe.
  if (vinculos.length > 0 && ctx.permissoes.includes('tenants.gerir')) throw new Recusa('email_em_outro_tenant');

  const pendente = await tx.convites.findFirst({
    where: { tenantId: alvo.id, email: novo.email, status: 'pendente' },
    select: { id: true, roleId: true, envios: true, enviadoEm: true },
  });
  let conviteId: string;
  if (pendente) {
    await exigirConviteAoAlcance(tx, ctx, alvo, pendente.roleId);
    exigirIntervalo(pendente, agora);
    await tx.convites.update({
      where: { id: pendente.id },
      data: { roleId: papel.id, nome: novo.nome, convidadoPorUserId: ctx.userId, updatedAt: agora },
    });
    conviteId = pendente.id;
  } else {
    const criado = await tx.convites.create({
      data: {
        tenantId: alvo.id,
        roleId: papel.id,
        email: novo.email,
        nome: novo.nome,
        convidadoPorUserId: ctx.userId,
        createdAt: agora,
        updatedAt: agora,
      },
    });
    conviteId = criado.id;
  }
  await registrarEvento(
    tx,
    {
      tipo: pendente ? 'convite_reenviado' : 'convite_criado',
      entidade: 'Convites',
      entidadeId: conviteId,
      ator: 'usuario',
      userId: ctx.userId,
      dados: { tenantId: alvo.id, papelId: papel.id },
    },
    relogio,
  );
  await enfileirarEnvio(tx, conviteId);
  return conviteId;
}

/** Conta o convite no limite por hora de quem convida. */
export async function dentroDoLimiteDeConvites(db: Db, ctx: CtxUsuario, relogio: Relogio): Promise<boolean> {
  const limite = { chave: `convites:ator:${ctx.userId}`, janelaSeg: 3600, max: CONVITES_POR_HORA };
  return (await consumirLimite(db, limite, relogio)).ok;
}

export async function convidarUsuario(
  db: Db,
  ctx: CtxUsuario,
  entrada: { tenantId: string; email: string; nome?: string | null; papelId: string },
  relogio: Relogio,
): Promise<{ ok: true; conviteId: string } | ErroUsuarios> {
  exigirPermissao(ctx, 'usuarios.gerir');
  const email = emailValido(entrada.email);
  if (!email) return erro('email_invalido');
  const semNome = entrada.nome === undefined || entrada.nome === null || entrada.nome === '';
  const nome = semNome ? null : nomeValido(entrada.nome, TAMANHO_MAXIMO_NOME_PESSOA);
  if (!semNome && !nome) return erro('nome_invalido');
  if (!(await resolverTenantAlvo(db.cliente(ctx), ctx, entrada.tenantId))) return erro('nao_encontrado');
  if (!(await dentroDoLimiteDeConvites(db, ctx, relogio))) return erro('limite_de_convites');

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const alvo = await resolverTenantAlvo(tx, ctx, entrada.tenantId);
      if (!alvo) throw new Recusa('nao_encontrado');
      await travarTenant(tx, alvo.id);
      const conviteId = await criarConviteNaTransacao(
        tx,
        ctx,
        alvo,
        { email, nome, papelId: entrada.papelId },
        relogio,
      );
      return { ok: true as const, conviteId };
    }),
  );
}

type AlvoConvite = { tenantId: string; conviteId: string };

export async function reenviarConvite(
  db: Db,
  ctx: CtxUsuario,
  entrada: AlvoConvite,
  relogio: Relogio,
): Promise<{ ok: true } | ErroUsuarios> {
  exigirPermissao(ctx, 'usuarios.gerir');
  const agora = relogio.agora();

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const alvo = await resolverTenantAlvo(tx, ctx, entrada.tenantId);
      if (!alvo) throw new Recusa('nao_encontrado');
      await travarTenant(tx, alvo.id);
      const convite = await tx.convites.findFirst({
        where: { id: entrada.conviteId, tenantId: alvo.id, status: 'pendente' },
        select: { id: true, roleId: true, envios: true, enviadoEm: true },
      });
      if (!convite) throw new Recusa('nao_encontrado');
      const papel = convite.roleId ? await papelDoTenant(tx, alvo, convite.roleId) : null;
      if (!papel) throw new Recusa('papel_invalido');
      if (excede(ctx, permissoesDoPapel(papel, alvo))) throw new Recusa('permissao_excedente');
      exigirIntervalo(convite, agora);

      await registrarEvento(
        tx,
        {
          tipo: 'convite_reenviado',
          entidade: 'Convites',
          entidadeId: convite.id,
          ator: 'usuario',
          userId: ctx.userId,
          dados: { tenantId: alvo.id },
        },
        relogio,
      );
      await enfileirarEnvio(tx, convite.id);
      return { ok: true as const };
    }),
  );
}

export async function revogarConvite(
  db: Db,
  ctx: CtxUsuario,
  entrada: AlvoConvite,
  relogio: Relogio,
): Promise<{ ok: true } | ErroUsuarios> {
  exigirPermissao(ctx, 'usuarios.gerir');
  const agora = relogio.agora();

  return comRecusa(() =>
    db.cliente(ctx).$transaction(async (tx) => {
      const alvo = await resolverTenantAlvo(tx, ctx, entrada.tenantId);
      if (!alvo) throw new Recusa('nao_encontrado');
      await travarTenant(tx, alvo.id);
      const convite = await tx.convites.findFirst({
        where: { id: entrada.conviteId, tenantId: alvo.id, status: 'pendente' },
        select: { roleId: true },
      });
      if (!convite) throw new Recusa('nao_encontrado');
      await exigirConviteAoAlcance(tx, ctx, alvo, convite.roleId);
      const { count } = await tx.convites.updateMany({
        where: { id: entrada.conviteId, tenantId: alvo.id, status: 'pendente' },
        data: {
          status: 'revogado',
          tokenHash: null,
          revogadoEm: agora,
          revogadoPorUserId: ctx.userId,
          updatedAt: agora,
        },
      });
      if (count === 0) throw new Recusa('nao_encontrado');
      await registrarEvento(
        tx,
        {
          tipo: 'convite_revogado',
          entidade: 'Convites',
          entidadeId: entrada.conviteId,
          ator: 'usuario',
          userId: ctx.userId,
          dados: { tenantId: alvo.id },
        },
        relogio,
      );
      return { ok: true as const };
    }),
  );
}
