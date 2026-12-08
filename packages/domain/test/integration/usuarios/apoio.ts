// Apoio dos testes do módulo de usuários: a Thrust, tenants de cliente com os seus papéis e
// pessoas, e um e-mail falso que guarda o que seria enviado.
import {
  resolverCtxUsuario,
  semearAdmin,
  type CtxUsuario,
  type Db,
  type EmailSaida,
  type MensagemEmail,
  type Relogio,
  type ResultadoEmail,
} from '../../../src/index.ts';

export const ADMIN = { email: 'admin@thrust.test', nome: 'Admin Thrust', senha: 'senha-longa-do-admin' };

/** Admin da plataforma, com todas as permissões. */
export async function ctxThrust(db: Db, relogio: Relogio): Promise<CtxUsuario> {
  const { userId } = await semearAdmin(db, ADMIN, relogio);
  return resolverCtxUsuario(db, userId);
}

export type TenantDeTeste = { tenantId: string; papelAdminId: string; admin: CtxUsuario };

/** Tenant de cliente com o papel Administrador e uma pessoa nele. */
export async function novoTenant(db: Db, nome: string): Promise<TenantDeTeste> {
  const cliente = db.cliente();
  const tenant = await cliente.tenants.create({ data: { nome, tipo: 'imobiliaria' } });
  const papel = await cliente.roles.create({
    data: { nome: 'Administrador', tenantId: tenant.id, administrador: true },
  });
  const admin = await novaPessoa(db, tenant.id, papel.id, `admin@${nome.toLowerCase()}.test`);
  return { tenantId: tenant.id, papelAdminId: papel.id, admin };
}

export async function novoPapel(db: Db, tenantId: string | null, nome: string, chaves: string[]): Promise<string> {
  const papel = await db
    .cliente()
    .roles.create({ data: { nome, tenantId, permissions: { create: chaves.map((chave) => ({ chave })) } } });
  return papel.id;
}

/** Pessoa já vinculada ao tenant, com o ctx dela. */
export async function novaPessoa(db: Db, tenantId: string, roleId: string, email: string): Promise<CtxUsuario> {
  const cliente = db.cliente();
  const usuario = await cliente.users.create({ data: { nome: email.split('@')[0]!, email, emailVerificado: true } });
  await cliente.tenantUsers.create({ data: { userId: usuario.id, tenantId, roleId } });
  return resolverCtxUsuario(db, usuario.id);
}

export type EmailFalso = EmailSaida & { enviados: MensagemEmail[]; proximo: ResultadoEmail | null };

export function emailFalso(): EmailFalso {
  const falso: EmailFalso = {
    enviados: [],
    proximo: null,
    async enviar(mensagem) {
      const resposta = falso.proximo ?? { status: 'enviada', id: `falso.${falso.enviados.length + 1}` };
      falso.proximo = null;
      if (resposta.status === 'enviada') falso.enviados.push(mensagem);
      return resposta;
    },
  };
  return falso;
}

export const URL_PAINEL = 'https://painel.thrust.test';

/** O token que vai no fragmento do link do e-mail. */
export function tokenDoEmail(mensagem: MensagemEmail): string {
  const achado = mensagem.texto.match(/https:\/\/painel\.thrust\.test\/convite#([A-Za-z0-9_-]+)/);
  if (!achado) throw new Error('e-mail sem link de convite');
  return achado[1]!;
}

export async function tiposDeEvento(db: Db): Promise<string[]> {
  const eventos = await db.cliente().eventos.findMany({ orderBy: { id: 'asc' }, select: { tipo: true } });
  return eventos.map((e) => e.tipo);
}

export async function jobsDeConvite(db: Db): Promise<{ conviteId: string; key: string | null }[]> {
  const { rows } = await db.pool.query<{ payload: { conviteId: string }; key: string | null }>(
    `SELECT j.payload, j.key
       FROM graphile_worker._private_jobs j
       JOIN graphile_worker._private_tasks t ON t.id = j.task_id
      WHERE t.identifier = 'enviarConvite'
      ORDER BY j.id`,
  );
  return rows.map((r) => ({ conviteId: r.payload.conviteId, key: r.key }));
}
