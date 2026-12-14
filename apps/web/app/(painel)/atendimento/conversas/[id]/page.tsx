import { notFound } from 'next/navigation';
import { listarConversas, obterConversa, relogioDoSistema } from '@thrust/domain';
import { ehUuid } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';
import { exigirSessao } from '../../../../../lib/sessao.ts';
import { Chat } from '../chat.tsx';
import { comoJson } from '../tipos.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Conversa — Thrust' };

export default async function PaginaConversa({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await exigirSessao();
  const { id } = await params;
  if (!ehUuid(id)) notFound();
  const [conversas, conversa] = await Promise.all([
    listarConversas(db(), sessao.ctx, relogioDoSistema),
    obterConversa(db(), sessao.ctx, id, relogioDoSistema),
  ]);
  if (!conversa) notFound();
  return (
    <Chat
      aba="conversas"
      listaInicial={{ conversas: comoJson(conversas) }}
      conversaInicial={comoJson(conversa)}
      permissoes={[...sessao.ctx.permissoes]}
    />
  );
}
