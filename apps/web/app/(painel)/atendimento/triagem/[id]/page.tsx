import { notFound } from 'next/navigation';
import { listarTriagem, obterConversa, relogioDoSistema } from '@thrust/domain';
import { ehUuid } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';
import { exigirSessao } from '../../../../../lib/sessao.ts';
import { Chat } from '../../conversas/chat.tsx';
import { lerEstado, lerPagina } from '../../conversas/paginas.ts';
import { comoJson } from '../../conversas/tipos.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Conversa na triagem — Thrust' };

type Rota = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ pagina?: string | string[]; estado?: string | string[] }>;
};

// A conversa que virou real com a tela aberta sai da lista, e continua aberta aqui.
export default async function PaginaConversaNaTriagem({ params, searchParams }: Rota) {
  const sessao = await exigirSessao();
  const [{ id }, busca] = await Promise.all([params, searchParams]);
  if (!ehUuid(id)) notFound();
  const estado = lerEstado(String(busca.estado ?? ''));
  const [lista, conversa] = await Promise.all([
    listarTriagem(db(), sessao.ctx, relogioDoSistema, lerPagina(String(busca.pagina ?? '')), estado),
    obterConversa(db(), sessao.ctx, id, relogioDoSistema),
  ]);
  if (!conversa) notFound();
  return (
    <Chat
      aba="triagem"
      estado={estado}
      listaInicial={comoJson(lista)}
      conversaInicial={comoJson(conversa)}
      permissoes={[...sessao.ctx.permissoes]}
    />
  );
}
