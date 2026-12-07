// Route Handlers do painel: a sessão vem do cookie, o ctx vem da sessão, e os erros do
// DOMAIN viram a resposta HTTP certa.
import { ErroSemPermissao, type ErroChat, type SessaoPainel } from '@thrust/domain';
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
