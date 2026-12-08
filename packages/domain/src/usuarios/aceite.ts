// Aceite do convite, pela página pública. Quem chega aqui não tem sessão: a prova é o token do
// link. Toda recusa ligada ao convite tem a mesma resposta, para o token não servir de sonda.
import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import { encerrarSessoes, ErroSenhaInvalida, gerarHashDaSenha, gravarCredencial } from '../acesso/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { TAMANHO_MAXIMO_NOME_PESSOA } from './convites.ts';
import { hashDoToken } from './envio.ts';
import { nomeValido } from './escopo.ts';

export type ErroAceite = { ok: false; codigo: 'convite_invalido' | 'senha_invalida' | 'nome_invalido' };

const INVALIDO: ErroAceite = Object.freeze({ ok: false, codigo: 'convite_invalido' });

/** Desfaz a transação do aceite. */
class ConviteInvalido extends Error {}

type Leitor = Pick<ReturnType<Db['cliente']>, 'convites'>;

/** O convite que o token abre agora: pendente, dentro do prazo e com papel. */
function convitePorHash(cliente: Leitor, tokenHash: string, agora: Date) {
  return cliente.convites.findFirst({
    where: { tokenHash, status: 'pendente', expiraEm: { gt: agora }, roleId: { not: null } },
    select: { id: true, email: true, nome: true, tenantId: true, roleId: true, tenant: { select: { nome: true } } },
  });
}

export type ConviteAberto = { ok: true; email: string; tenant: string; nome: string | null };

/** O que a página mostra antes de pedir a senha. Não gasta o token. */
export async function consultarConvite(db: Db, token: unknown, relogio: Relogio): Promise<ConviteAberto | ErroAceite> {
  const tokenHash = hashDoToken(token);
  if (!tokenHash) return INVALIDO;
  const convite = await convitePorHash(db.cliente(CTX_SISTEMA), tokenHash, relogio.agora());
  if (!convite) return INVALIDO;
  return { ok: true, email: convite.email, tenant: convite.tenant.nome, nome: convite.nome };
}

/**
 * Conclui o cadastro: cria o usuário com a senha e o vínculo com o tenant e o papel do convite.
 * O token vale uma vez. Quem já tinha conta e estava sem tenant é reaproveitado, com senha nova
 * e sem as sessões antigas.
 */
export async function aceitarConvite(
  db: Db,
  entrada: { token: unknown; nome: unknown; senha: unknown },
  relogio: Relogio,
): Promise<{ ok: true } | ErroAceite> {
  const agora = relogio.agora();
  const cliente = db.cliente(CTX_SISTEMA);
  const tokenHash = hashDoToken(entrada.token);
  if (!tokenHash) return INVALIDO;
  // O token é conferido antes da senha: sem convite válido, ninguém gasta o hash da senha.
  const visto = await convitePorHash(cliente, tokenHash, agora);
  if (!visto) return INVALIDO;

  const nome = nomeValido(entrada.nome, TAMANHO_MAXIMO_NOME_PESSOA);
  if (!nome) return { ok: false, codigo: 'nome_invalido' };
  let senha: string;
  try {
    if (typeof entrada.senha !== 'string') throw new ErroSenhaInvalida('A senha é obrigatória.');
    senha = await gerarHashDaSenha(entrada.senha);
  } catch (e) {
    if (e instanceof ErroSenhaInvalida) return { ok: false, codigo: 'senha_invalida' };
    throw e;
  }

  try {
    await cliente.$transaction(async (tx) => {
      // Uso único: só um aceite muda o convite de pendente para aceito, e só com o token atual.
      const { count } = await tx.convites.updateMany({
        where: { id: visto.id, status: 'pendente', tokenHash, expiraEm: { gt: agora }, roleId: { not: null } },
        data: { status: 'aceito', aceitoEm: agora, tokenHash: null, updatedAt: agora },
      });
      if (count === 0) throw new ConviteInvalido();
      const convite = await tx.convites.findUniqueOrThrow({
        where: { id: visto.id },
        select: { id: true, email: true, tenantId: true, roleId: true },
      });

      await tx.$queryRaw`SELECT 1 FROM "Users" WHERE email = ${convite.email} FOR UPDATE`;
      const existente = await tx.users.findUnique({
        where: { email: convite.email },
        select: { id: true, _count: { select: { tenantUsers: true } } },
      });
      // Um tenant por usuário: quem já pertence a algum não entra em outro pelo convite.
      if (existente && existente._count.tenantUsers > 0) throw new ConviteInvalido();

      let userId: string;
      if (existente) {
        userId = existente.id;
        await tx.users.update({ where: { id: userId }, data: { nome, emailVerificado: true, updatedAt: agora } });
        await encerrarSessoes(tx, userId);
      } else {
        const criado = await tx.users.create({
          data: { email: convite.email, nome, emailVerificado: true, createdAt: agora, updatedAt: agora },
        });
        userId = criado.id;
      }
      await gravarCredencial(tx, userId, senha, agora);
      await tx.tenantUsers.create({
        data: { userId, tenantId: convite.tenantId, roleId: convite.roleId!, createdAt: agora, updatedAt: agora },
      });
      await tx.convites.update({ where: { id: convite.id }, data: { aceitoPorUserId: userId } });
      const outros = await tx.convites.updateMany({
        where: { email: convite.email, status: 'pendente' },
        data: { status: 'revogado', tokenHash: null, revogadoEm: agora, updatedAt: agora },
      });

      const dados = { tenantId: convite.tenantId, papelId: convite.roleId!, conviteId: convite.id };
      await registrarEvento(
        tx,
        {
          tipo: existente ? 'usuario_vinculado' : 'usuario_criado',
          entidade: 'Users',
          entidadeId: userId,
          ator: 'usuario',
          userId,
          dados,
        },
        relogio,
      );
      await registrarEvento(
        tx,
        {
          tipo: 'convite_aceito',
          entidade: 'Convites',
          entidadeId: convite.id,
          ator: 'usuario',
          userId,
          dados: { tenantId: convite.tenantId, outrosConvitesRevogados: outros.count },
        },
        relogio,
      );
    });
  } catch (e) {
    // P2002: outro aceite criou o mesmo e-mail ou o mesmo vínculo primeiro.
    if (e instanceof ConviteInvalido || (e as { code?: string }).code === 'P2002') return INVALIDO;
    throw e;
  }
  return { ok: true };
}
