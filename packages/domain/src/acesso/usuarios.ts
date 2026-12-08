// O primeiro admin entra por seed, e os demais por convite (módulo usuarios). A senha de todos
// é gravada aqui, com o hash do Better Auth (scrypt), para o login conferir.
import { hashPassword } from 'better-auth/crypto';
import type { Db, Relogio, Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { PAPEL_ADMIN_THRUST, PERMISSOES } from './permissoes.ts';

export const TAMANHO_MINIMO_SENHA = 12;
/** Limite da biblioteca de login: acima disso o login recusa a senha. */
export const TAMANHO_MAXIMO_SENHA = 128;

/** Provedor das contas de e-mail e senha no Better Auth. */
export const PROVEDOR_SENHA = 'credential';

const TENANT_PLATAFORMA = 'Thrust';

export class ErroSenhaInvalida extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = 'ErroSenhaInvalida';
  }
}

export class ErroUsuarioNaoEncontrado extends Error {
  constructor(email: string) {
    super(`Não há usuário com o e-mail ${email}.`);
    this.name = 'ErroUsuarioNaoEncontrado';
  }
}

export function validarSenha(senha: string): void {
  if (senha.length < TAMANHO_MINIMO_SENHA) {
    throw new ErroSenhaInvalida(`A senha precisa de pelo menos ${TAMANHO_MINIMO_SENHA} caracteres.`);
  }
  if (senha.length > TAMANHO_MAXIMO_SENHA) {
    throw new ErroSenhaInvalida(`A senha pode ter no máximo ${TAMANHO_MAXIMO_SENHA} caracteres.`);
  }
}

export const normalizarEmail = (email: string) => email.trim().toLowerCase();

export type NovoAdmin = { email: string; nome: string; senha: string };
export type AdminSemeado = { userId: string; tenantId: string; usuarioCriado: boolean };

/**
 * Cria o tenant da plataforma, o papel admin_thrust, que é o administrador dela, com todas as
 * permissões, e o usuário admin. Pode rodar de novo: completa o que faltar e não troca a senha
 * de quem já existe.
 */
export async function semearAdmin(db: Db, admin: NovoAdmin, relogio: Relogio): Promise<AdminSemeado> {
  validarSenha(admin.senha);
  const email = normalizarEmail(admin.email);
  const senha = await hashPassword(admin.senha);
  const agora = relogio.agora();
  const datas = { createdAt: agora, updatedAt: agora };

  return db.cliente().$transaction(async (tx) => {
    const tenant =
      (await tx.tenants.findFirst({ where: { nome: TENANT_PLATAFORMA, tipo: 'plataforma' } })) ??
      (await tx.tenants.create({ data: { nome: TENANT_PLATAFORMA, tipo: 'plataforma', ...datas } }));

    const existentePapel = await tx.roles.findFirst({ where: { nome: PAPEL_ADMIN_THRUST, tenantId: null } });
    const papel = existentePapel
      ? await tx.roles.update({ where: { id: existentePapel.id }, data: { administrador: true } })
      : await tx.roles.create({ data: { nome: PAPEL_ADMIN_THRUST, administrador: true, ...datas } });
    await tx.permissions.createMany({
      data: PERMISSOES.map((chave) => ({ roleId: papel.id, chave, ...datas })),
      skipDuplicates: true,
    });

    const existente = await tx.users.findUnique({ where: { email } });
    const usuario =
      existente ?? (await tx.users.create({ data: { email, nome: admin.nome, emailVerificado: true, ...datas } }));
    const conta = await tx.contas.findFirst({ where: { userId: usuario.id, provedorId: PROVEDOR_SENHA } });
    if (!conta) {
      await tx.contas.create({
        data: { userId: usuario.id, contaId: usuario.id, provedorId: PROVEDOR_SENHA, senha, ...datas },
      });
    }

    await tx.tenantUsers.upsert({
      where: { userId_tenantId: { userId: usuario.id, tenantId: tenant.id } },
      create: { userId: usuario.id, tenantId: tenant.id, roleId: papel.id, ...datas },
      update: {},
    });
    return { userId: usuario.id, tenantId: tenant.id, usuarioCriado: !existente };
  });
}

/** Confere a política de senha e devolve o hash que o login sabe conferir. */
export async function gerarHashDaSenha(senha: string): Promise<string> {
  validarSenha(senha);
  return hashPassword(senha);
}

/** Grava o hash como a senha do usuário, criando a conta de e-mail e senha se não houver. */
export async function gravarCredencial(
  tx: Pick<Transacao, 'contas'>,
  userId: string,
  senha: string,
  agora: Date,
): Promise<void> {
  await tx.contas.upsert({
    where: { provedorId_contaId: { provedorId: PROVEDOR_SENHA, contaId: userId } },
    create: { userId, contaId: userId, provedorId: PROVEDOR_SENHA, senha, createdAt: agora, updatedAt: agora },
    update: { senha, updatedAt: agora },
  });
}

/** Apaga as sessões do usuário: ele sai do painel na requisição seguinte. */
export async function encerrarSessoes(tx: Pick<Transacao, 'sessoes'>, userId: string): Promise<number> {
  const { count } = await tx.sessoes.deleteMany({ where: { userId } });
  return count;
}

/** Troca a senha de um usuário e encerra as sessões dele, tudo de uma vez. */
export async function definirSenha(
  db: Db,
  entrada: { email: string; senha: string },
  relogio: Relogio,
): Promise<{ userId: string; sessoesEncerradas: number }> {
  validarSenha(entrada.senha);
  const email = normalizarEmail(entrada.email);
  const senha = await hashPassword(entrada.senha);
  const agora = relogio.agora();

  return db.cliente().$transaction(async (tx) => {
    const usuario = await tx.users.findUnique({ where: { email } });
    if (!usuario) throw new ErroUsuarioNaoEncontrado(email);

    const count = await encerrarSessoes(tx, usuario.id);
    await gravarCredencial(tx, usuario.id, senha, agora);
    await registrarEvento(
      tx,
      {
        tipo: 'senha_redefinida',
        entidade: 'Users',
        entidadeId: usuario.id,
        ator: 'sistema',
        dados: { sessoesEncerradas: count },
      },
      relogio,
    );
    return { userId: usuario.id, sessoesEncerradas: count };
  });
}
