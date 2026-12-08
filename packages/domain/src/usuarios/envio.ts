// Envio do convite, rodado pelo worker. O token do link nasce aqui e sai só no e-mail: o banco
// guarda o SHA-256 dele, e a fila carrega só o id do convite. Cada envio troca o token, então
// o link de um e-mail anterior deixa de valer.
import { createHash, randomBytes } from 'node:crypto';
import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { MAXIMO_DE_ENVIOS, VALIDADE_DO_CONVITE_MS } from './convites.ts';
import { montarEmailConvite, type EmailSaida } from './email.ts';

const FORMATO_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/** 32 bytes aleatórios em base64url: 43 caracteres. */
export function gerarToken(): string {
  return randomBytes(32).toString('base64url');
}

/** O que fica gravado no lugar do token. Null se o texto não tem formato de token. */
export function hashDoToken(token: unknown): string | null {
  if (typeof token !== 'string' || !FORMATO_TOKEN.test(token)) return null;
  return createHash('sha256').update(token).digest('base64url');
}

/** Falha passageira do provedor: a fila tenta de novo. */
export class ErroEnvioPassageiro extends Error {
  readonly codigoErro: string;
  readonly esperaMinimaMs: number | undefined;
  constructor(codigoErro: string, esperaMinimaMs?: number) {
    super(`Envio do convite falhou por ora: ${codigoErro}.`);
    this.name = 'ErroEnvioPassageiro';
    this.codigoErro = codigoErro;
    this.esperaMinimaMs = esperaMinimaMs;
  }
}

export type ResultadoEnvioConvite = { resultado: 'enviado' | 'ignorado' | 'nao_enviado' | 'falhou' };

export type DepsEnvioConvite = {
  email: EmailSaida;
  /** Endereço do painel, da configuração. O link nunca sai do que a requisição informa. */
  urlPainel: string;
  relogio: Relogio;
  /** A fila não vai tentar de novo: a falha passageira fica gravada no convite em vez de lançar. */
  ultimaTentativa?: boolean;
};

export async function enviarConvite(db: Db, conviteId: string, deps: DepsEnvioConvite): Promise<ResultadoEnvioConvite> {
  const { relogio } = deps;
  const cliente = db.cliente(CTX_SISTEMA);
  const agora = relogio.agora();
  const convite = await cliente.convites.findUnique({
    where: { id: conviteId },
    select: {
      id: true,
      status: true,
      roleId: true,
      email: true,
      nome: true,
      envios: true,
      tenantId: true,
      tenant: { select: { nome: true } },
    },
  });
  if (!convite || convite.status !== 'pendente' || !convite.roleId || convite.envios >= MAXIMO_DE_ENVIOS) {
    return { resultado: 'ignorado' };
  }
  const evento = (tipo: string, dados: Record<string, string> = {}) => ({
    tipo,
    entidade: 'Convites',
    entidadeId: convite.id,
    ator: 'sistema' as const,
    dados: { tenantId: convite.tenantId, ...dados },
  });

  // Quem já pertence a um tenant não recebe convite. O convite segue pendente e com cara de
  // enviado: quem convidou não tem como saber, por ele, que o e-mail existe em outro tenant.
  const vinculos = await cliente.tenantUsers.count({ where: { user: { email: convite.email } } });
  if (vinculos > 0) {
    await cliente.$transaction(async (tx) => {
      await tx.convites.updateMany({
        where: { id: convite.id, status: 'pendente' },
        data: {
          tokenHash: null,
          // A validade é a de um envio de verdade: a lista de quem convidou mostra o mesmo.
          expiraEm: new Date(agora.getTime() + VALIDADE_DO_CONVITE_MS),
          enviadoEm: agora,
          envios: { increment: 1 },
          falhaEnvio: null,
          updatedAt: agora,
        },
      });
      await registrarEvento(tx, evento('convite_nao_enviado'), relogio);
    });
    return { resultado: 'nao_enviado' };
  }

  const token = gerarToken();
  // O hash é gravado antes do envio: quando o e-mail chegar, o link já vale.
  const { count } = await cliente.convites.updateMany({
    where: { id: convite.id, status: 'pendente' },
    data: {
      tokenHash: hashDoToken(token),
      expiraEm: new Date(agora.getTime() + VALIDADE_DO_CONVITE_MS),
      updatedAt: agora,
    },
  });
  if (count === 0) return { resultado: 'ignorado' };

  const link = `${deps.urlPainel.replace(/\/+$/, '')}/convite#${token}`;
  const mensagem = montarEmailConvite({
    tenant: convite.tenant.nome,
    nome: convite.nome,
    link,
    validadeHoras: VALIDADE_DO_CONVITE_MS / 3_600_000,
  });
  const resposta = await deps.email.enviar({ para: convite.email, ...mensagem });

  if (resposta.status === 'repetir' && !deps.ultimaTentativa) {
    throw new ErroEnvioPassageiro(resposta.codigoErro, resposta.esperaMinimaMs);
  }
  if (resposta.status !== 'enviada') {
    await cliente.$transaction(async (tx) => {
      await tx.convites.updateMany({
        where: { id: convite.id },
        data: { falhaEnvio: resposta.codigoErro, updatedAt: agora },
      });
      await registrarEvento(tx, evento('convite_envio_falhou', { codigoErro: resposta.codigoErro }), relogio);
    });
    return { resultado: 'falhou' };
  }
  await cliente.$transaction(async (tx) => {
    await tx.convites.updateMany({
      where: { id: convite.id },
      data: { enviadoEm: agora, envios: { increment: 1 }, falhaEnvio: null, updatedAt: agora },
    });
    await registrarEvento(tx, evento('convite_enviado', { emailId: resposta.id }), relogio);
  });
  return { resultado: 'enviado' };
}
