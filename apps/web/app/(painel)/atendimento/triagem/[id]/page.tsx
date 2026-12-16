import { notFound } from 'next/navigation';
import { obterConversa, relogioDoSistema } from '@thrust/domain';
import { ehUuid } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';
import { exigirSessao } from '../../../../../lib/sessao.ts';
import { ConversaDoChat } from '../../conversas/chat.tsx';
import { comoJson } from '../../conversas/tipos.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Conversa na triagem — Thrust' };

// A conversa que virou real com a tela aberta sai da lista, e continua aberta aqui.
export default async function PaginaConversaNaTriagem({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await exigirSessao();
  const { id } = await params;
  if (!ehUuid(id)) notFound();
  const conversa = await obterConversa(db(), sessao.ctx, id, relogioDoSistema);
  if (!conversa) notFound();
  return <ConversaDoChat aba="triagem" conversaInicial={comoJson(conversa)} permissoes={[...sessao.ctx.permissoes]} />;
}
