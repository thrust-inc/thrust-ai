import { listarTriagem, relogioDoSistema } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { Chat } from '../conversas/chat.tsx';
import { lerEstado, lerPagina } from '../conversas/paginas.ts';
import { comoJson } from '../conversas/tipos.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Triagem — Thrust' };

type Busca = { searchParams: Promise<{ pagina?: string | string[]; estado?: string | string[] }> };

export default async function PaginaTriagem({ searchParams }: Busca) {
  const sessao = await exigirSessao();
  const busca = await searchParams;
  const estado = lerEstado(String(busca.estado ?? ''));
  const pagina = lerPagina(String(busca.pagina ?? ''));
  const lista = await listarTriagem(db(), sessao.ctx, relogioDoSistema, pagina, estado);
  return (
    <Chat
      aba="triagem"
      estado={estado}
      listaInicial={comoJson(lista)}
      conversaInicial={null}
      permissoes={[...sessao.ctx.permissoes]}
    />
  );
}
