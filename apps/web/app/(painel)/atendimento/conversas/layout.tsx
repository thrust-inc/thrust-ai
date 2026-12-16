import type { ReactNode } from 'react';
import { listarConversas, relogioDoSistema } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { ListaDoChat } from './chat.tsx';
import { comoJson } from './tipos.ts';

export const dynamic = 'force-dynamic';

// A lista da aba Conversas fica no layout: abrir uma conversa troca só a página, e a lista, com a
// rolagem, continua onde estava.
export default async function LayoutConversas({ children }: { children: ReactNode }) {
  const sessao = await exigirSessao();
  const conversas = await listarConversas(db(), sessao.ctx, relogioDoSistema);
  return (
    <ListaDoChat
      aba="conversas"
      listaInicial={{ conversas: comoJson(conversas) }}
      permissoes={[...sessao.ctx.permissoes]}
    >
      {children}
    </ListaDoChat>
  );
}
