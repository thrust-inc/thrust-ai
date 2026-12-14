import { listarConversas, relogioDoSistema } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { Chat } from './chat.tsx';
import { comoJson } from './tipos.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Conversas — Thrust' };

export default async function PaginaConversas() {
  const sessao = await exigirSessao();
  const conversas = await listarConversas(db(), sessao.ctx, relogioDoSistema);
  return (
    <Chat
      aba="conversas"
      listaInicial={{ conversas: comoJson(conversas) }}
      conversaInicial={null}
      permissoes={[...sessao.ctx.permissoes]}
    />
  );
}
