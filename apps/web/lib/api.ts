// Route Handlers do painel: a sessão vem do cookie, o ctx vem da sessão, e os erros do
// DOMAIN viram a resposta HTTP certa.
import {
  ErroSemPermissao,
  type CodigoErroUsuarios,
  type ErroChat,
  type ErroMarcarVisita,
  type ErroRetomadas,
  type ErroUsuarios,
  type SessaoPainel,
} from '@thrust/domain';
import { origemValida } from './publico.ts';
import { sessaoOuRecusa } from './sessao.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function ehUuid(valor: string): boolean {
  return UUID.test(valor);
}

/** Roda o handler com a sessão. Sem sessão, 401; sem a permissão, 403. */
export async function comSessao(handler: (sessao: SessaoPainel) => Promise<Response>): Promise<Response> {
  const { sessao, recusa } = await sessaoOuRecusa();
  if (recusa) return recusa;
  try {
    return await handler(sessao);
  } catch (erro) {
    if (erro instanceof ErroSemPermissao) return Response.json({ erro: 'sem permissão' }, { status: 403 });
    throw erro;
  }
}

export const NAO_ENCONTRADA = () => Response.json({ erro: 'nao_encontrada' }, { status: 404 });
export const NAO_ENCONTRADO = () => Response.json({ erro: 'nao_encontrado' }, { status: 404 });

const STATUS_DO_ERRO: Record<ErroChat['codigo'], number> = {
  nao_encontrada: 404,
  parametro_invalido: 400,
  // A conversa mudou de estado, a janela fechou ou o lead saiu: o pedido era válido, mas não cabe mais.
  estado_invalido: 409,
  janela_fechada: 409,
  opt_out: 409,
};

/** Resultado de uma ação do CHAT como resposta HTTP, com o código do erro no corpo. */
export function respostaDoChat(r: { ok: true } | ErroChat): Response {
  return r.ok ? Response.json(r) : Response.json({ erro: r.codigo }, { status: STATUS_DO_ERRO[r.codigo] });
}

const STATUS_DA_VISITA: Record<ErroMarcarVisita['codigo'], number> = {
  nao_encontrada: 404,
  parametro_invalido: 400,
  // A conversa não tem produto, o lead já tem visita ou o horário foi ocupado: o pedido não cabe mais.
  sem_produto: 409,
  ja_tem_visita: 409,
  horario_indisponivel: 409,
};

/** Resultado de marcar, remarcar ou cancelar visita como resposta HTTP, com o código do erro no corpo. */
export function respostaDaVisita(r: { ok: true } | ErroMarcarVisita): Response {
  return r.ok ? Response.json(r) : Response.json({ erro: r.codigo }, { status: STATUS_DA_VISITA[r.codigo] });
}

/** Resultado de salvar as retomadas de um modelo: a lista recusada volta com o problema de cada retomada. */
export function respostaDasRetomadas(r: { ok: true } | ErroRetomadas): Response {
  if (r.ok) return Response.json(r);
  if (r.codigo === 'nao_encontrado') return NAO_ENCONTRADO();
  return Response.json({ erro: r.codigo, problemas: r.problemas }, { status: 400 });
}

/**
 * Para as rotas que mudam usuários, papéis e clientes: além da sessão, a requisição tem de ter
 * saído de uma página do próprio painel.
 */
export async function comSessaoEOrigem(
  req: Request,
  handler: (sessao: SessaoPainel, corpo: Record<string, unknown>) => Promise<Response>,
): Promise<Response> {
  const urlBase = process.env.BETTER_AUTH_URL;
  if (!urlBase) throw new Error('BETTER_AUTH_URL não definida');
  if (!origemValida(req, urlBase)) return Response.json({ erro: 'origem_invalida' }, { status: 403 });
  return comSessao(async (sessao) => {
    const corpo: unknown = req.method === 'DELETE' ? {} : await req.json().catch(() => null);
    if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
      return Response.json({ erro: 'parametro_invalido' }, { status: 400 });
    }
    return handler(sessao, corpo as Record<string, unknown>);
  });
}

const STATUS_DE_USUARIOS: Record<CodigoErroUsuarios, number> = {
  nao_encontrado: 404,
  nome_invalido: 400,
  email_invalido: 400,
  tipo_invalido: 400,
  permissao_invalida: 400,
  papel_invalido: 400,
  // Quem pede não pode conceder, alterar ou retirar isso.
  permissao_excedente: 403,
  proprio_usuario: 403,
  papel_protegido: 409,
  papel_em_uso: 409,
  nome_em_uso: 409,
  ja_e_usuario: 409,
  email_em_outro_tenant: 409,
  ultimo_admin: 409,
  limite_de_convites: 429,
  limite_de_envios: 429,
  aguarde_reenvio: 429,
};

/** Resultado de uma ação do módulo de usuários como resposta HTTP, com o código do erro no corpo. */
export function respostaDeUsuarios(r: { ok: true } | ErroUsuarios): Response {
  return r.ok ? Response.json(r) : Response.json({ erro: r.codigo }, { status: STATUS_DE_USUARIOS[r.codigo] });
}

/** Texto do corpo, ou vazio: a validação de verdade é do DOMAIN. */
export const texto = (valor: unknown): string => (typeof valor === 'string' ? valor : '');
