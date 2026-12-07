// Login do painel (plano, etapa 5, B2): e-mail e senha com Better Auth, sessão no banco e
// limite de tentativas por IP. O Better Auth não sai deste módulo: os apps recebem só
// Request, Response e o ctx do usuário.
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import { relogioDoSistema } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { resolverCtxUsuario } from './ctx.ts';
import { TAMANHO_MAXIMO_SENHA, TAMANHO_MINIMO_SENHA } from './usuarios.ts';

/** Onde o web monta as rotas do login. */
export const CAMINHO_BASE_ACESSO = '/api/auth';

/** Prefixo do cookie. Com a URL base em https, o navegador recebe `__Secure-thrust.session_token`. */
export const PREFIXO_COOKIE = 'thrust';
export const COOKIES_DE_SESSAO = Object.freeze([
  `${PREFIXO_COOKIE}.session_token`,
  `__Secure-${PREFIXO_COOKIE}.session_token`,
] as const);

/**
 * O App Platform da DigitalOcean põe o IP do cliente neste header. O x-forwarded-for traz o
 * IP do ingress, igual para todo mundo, e por isso não é lido.
 */
export const HEADER_IP = 'do-connecting-ip';

const ROTA_ENTRAR = '/sign-in/email';
const ROTA_SAIR = '/sign-out';
const ROTA_SESSAO = '/get-session';
// Só estas rotas da biblioteca ficam abertas. Cadastro, troca de e-mail, redefinição de senha
// e login social não existem na Fase 1, e o que não está na lista responde 404.
const ROTAS_ABERTAS = new Set([`POST ${ROTA_ENTRAR}`, `POST ${ROTA_SAIR}`, `GET ${ROTA_SESSAO}`]);

const DIA_SEG = 24 * 60 * 60;

export type ConfigAcesso = {
  /** Assina o cookie da sessão. Pelo menos 32 caracteres aleatórios. */
  segredo: string;
  /** URL pública do web, por exemplo https://painel.exemplo.com. Define o Secure do cookie. */
  urlBase: string;
  /** Tentativas de login por IP. Conta toda tentativa, certa ou errada. */
  limiteLogin?: { janelaSeg: number; max: number };
};

export type SessaoPainel = { ctx: CtxUsuario; nome: string; email: string };

export interface Acesso {
  /** Atende as rotas do login em /api/auth: entrar, sair e consultar a sessão. */
  tratar(req: Request): Promise<Response>;
  /**
   * Sessão a partir dos headers da requisição. O tenant vem do vínculo do usuário, e nada
   * do corpo ou da URL entra aqui. Sem sessão válida, devolve null.
   * Lança ErroSemVinculo ou ErroVinculoAmbiguo quando o usuário não tem um tenant único.
   */
  sessao(headers: Headers): Promise<SessaoPainel | null>;
}

const naoEncontrada = () => Response.json({ message: 'Not found' }, { status: 404 });

/** Rota da biblioteca, sem o caminho base. Caminho fora do formato esperado não tem rota. */
function rotaDe(req: Request): string | null {
  const { pathname } = new URL(req.url);
  if (!pathname.startsWith(`${CAMINHO_BASE_ACESSO}/`)) return null;
  return pathname.slice(CAMINHO_BASE_ACESSO.length);
}

function ipDe(headers: Headers): string {
  return headers.get(HEADER_IP)?.trim() || 'desconhecido';
}

export function criarAcesso(db: Db, config: ConfigAcesso, relogio: Relogio = relogioDoSistema): Acesso {
  if (config.segredo.length < 32) throw new Error('O segredo do login precisa de pelo menos 32 caracteres.');
  const limite = config.limiteLogin ?? { janelaSeg: 15 * 60, max: 5 };

  const auth = betterAuth({
    appName: 'Thrust',
    // Sem barra no fim: a origem aceita no login é comparada com esta URL.
    baseURL: config.urlBase.replace(/\/+$/, ''),
    basePath: CAMINHO_BASE_ACESSO,
    secret: config.segredo,
    database: prismaAdapter(db.cliente(), { provider: 'postgresql', transaction: true }),
    telemetry: { enabled: false },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: TAMANHO_MINIMO_SENHA,
      maxPasswordLength: TAMANHO_MAXIMO_SENHA,
    },
    user: {
      modelName: 'users',
      fields: { name: 'nome', emailVerified: 'emailVerificado', image: 'imagem' },
    },
    session: {
      modelName: 'sessoes',
      fields: { expiresAt: 'expiraEm', ipAddress: 'ip' },
      expiresIn: 7 * DIA_SEG,
      updateAge: DIA_SEG,
      // Sem cópia da sessão no cookie: cada requisição consulta o banco, e apagar a linha
      // de Sessoes encerra a sessão na hora.
      cookieCache: { enabled: false },
    },
    account: {
      modelName: 'contas',
      fields: { accountId: 'contaId', providerId: 'provedorId', password: 'senha' },
    },
    verification: {
      modelName: 'verificacoes',
      fields: { identifier: 'identificador', value: 'valor', expiresAt: 'expiraEm' },
    },
    rateLimit: {
      // Ligado também fora de produção, onde a biblioteca desliga por padrão.
      enabled: true,
      // No banco, para o contador valer com mais de uma instância do web.
      storage: 'database',
      modelName: 'limitesTaxa',
      fields: { key: 'chave', count: 'contagem', lastRequest: 'ultimaRequisicao' },
      customRules: { [ROTA_ENTRAR]: { window: limite.janelaSeg, max: limite.max } },
    },
    advanced: {
      cookiePrefix: PREFIXO_COOKIE,
      // O Secure entra sozinho quando a URL base é https; forçar quebraria o localhost.
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      // O id é o uuid v7 que o Prisma gera.
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: [HEADER_IP] },
    },
    // Por último, como a biblioteca pede: no Next, não renova a sessão dentro de um
    // Server Component, que não pode gravar cookie. Fora do Next não faz nada.
    plugins: [nextCookies()],
  });

  async function usuarioDaSessao(headers: Headers) {
    const sessao = await auth.api.getSession({ headers });
    return sessao?.user ?? null;
  }

  async function auditarEntrada(req: Request, res: Response): Promise<void> {
    const ip = ipDe(req.headers);
    if (res.status === 200) {
      const corpo = (await res.clone().json()) as { user?: { id?: string } };
      const userId = corpo.user?.id;
      if (!userId) return;
      await registrarEvento(
        db.cliente(),
        { tipo: 'login', entidade: 'Users', entidadeId: userId, ator: 'usuario', userId, dados: { ip } },
        relogio,
      );
      return;
    }
    // O e-mail tentado não é gravado: pode ser de outra pessoa ou uma senha digitada no campo errado.
    if (res.status === 429) {
      const esperaSeg = Number(res.headers.get('x-retry-after')) || null;
      await registrarEvento(
        db.cliente(),
        { tipo: 'login_bloqueado', entidade: 'Acesso', entidadeId: ip, ator: 'sistema', dados: { esperaSeg } },
        relogio,
      );
      return;
    }
    if (res.status === 401) {
      await registrarEvento(
        db.cliente(),
        { tipo: 'login_falhou', entidade: 'Acesso', entidadeId: ip, ator: 'sistema' },
        relogio,
      );
    }
  }

  return {
    async tratar(req) {
      const rota = rotaDe(req);
      if (!rota || !ROTAS_ABERTAS.has(`${req.method} ${rota}`)) return naoEncontrada();

      if (rota === ROTA_SAIR) {
        // A sessão some quando a biblioteca atende; quem saiu é lido antes.
        const usuario = await usuarioDaSessao(req.headers);
        const res = await auth.handler(req);
        if (usuario && res.ok) {
          await registrarEvento(
            db.cliente(),
            { tipo: 'logout', entidade: 'Users', entidadeId: usuario.id, ator: 'usuario', userId: usuario.id },
            relogio,
          );
        }
        return res;
      }

      const res = await auth.handler(req);
      if (rota === ROTA_ENTRAR) await auditarEntrada(req, res);
      return res;
    },

    async sessao(headers) {
      const usuario = await usuarioDaSessao(headers);
      if (!usuario) return null;
      const ctx = await resolverCtxUsuario(db, usuario.id);
      return { ctx, nome: usuario.name, email: usuario.email };
    },
  };
}
