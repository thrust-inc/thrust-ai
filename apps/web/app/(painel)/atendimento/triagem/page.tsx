import { listarTriagem, relogioDoSistema } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { Chat } from '../conversas/chat.tsx';
import { lerPagina } from '../conversas/paginas.ts';
import { comoJson } from '../conversas/tipos.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Triagem — Thrust' };

type Busca = { searchParams: Promise<{ pagina?: string | string[] }> };

export default async function PaginaTriagem({ searchParams }: Busca) {
  const sessao = await exigirSessao();
  const { pagina } = await searchParams;
  const lista = await listarTriagem(db(), sessao.ctx, relogioDoSistema, lerPagina(String(pagina ?? '')));
  return (
    <Chat aba="triagem" listaInicial={comoJson(lista)} conversaInicial={null} permissoes={[...sessao.ctx.permissoes]} />
  );
}
