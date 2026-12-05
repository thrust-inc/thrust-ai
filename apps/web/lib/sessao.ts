// Sessão do painel no servidor. O proxy só olha se o cookie existe; quem decide é esta
// consulta ao banco, chamada por cada página, Route Handler e Server Action.
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ErroSemVinculo, ErroVinculoAmbiguo, type SessaoPainel } from '@thrust/domain';
import { acesso } from './acesso.ts';

type Leitura = { sessao: SessaoPainel | null; semVinculo: boolean };

/**
 * Uma consulta por requisição, mesmo que layout e página perguntem.
 * Serve direto à tela de login e à de sem acesso, que não exigem sessão.
 */
export const lerSessao = cache(async (): Promise<Leitura> => {
  try {
    return { sessao: await acesso().sessao(await headers()), semVinculo: false };
  } catch (erro) {
    if (erro instanceof ErroSemVinculo || erro instanceof ErroVinculoAmbiguo) {
      return { sessao: null, semVinculo: true };
    }
    throw erro;
  }
});

/** Para páginas e Server Actions: sem sessão, vai para o login. */
export async function exigirSessao(): Promise<SessaoPainel> {
  const { sessao, semVinculo } = await lerSessao();
  if (semVinculo) redirect('/sem-acesso');
  if (!sessao) redirect('/login');
  return sessao;
}

/** Para Route Handlers: sem sessão, a resposta é 401 (ou 403 para quem não tem tenant). */
export async function sessaoOuRecusa(): Promise<
  { sessao: SessaoPainel; recusa?: undefined } | { sessao?: undefined; recusa: Response }
> {
  const { sessao, semVinculo } = await lerSessao();
  if (semVinculo) return { recusa: Response.json({ erro: 'sem acesso' }, { status: 403 }) };
  if (!sessao) return { recusa: Response.json({ erro: 'não autenticado' }, { status: 401 }) };
  return { sessao };
}
