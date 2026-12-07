// Route Handlers do painel: a sessão vem do cookie, o ctx vem da sessão, e os erros do
// DOMAIN viram a resposta HTTP certa.
import { ErroSemPermissao, type SessaoPainel } from '@thrust/domain';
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
