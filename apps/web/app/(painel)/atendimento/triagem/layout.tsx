import type { ReactNode } from 'react';
import { listarTriagem, relogioDoSistema } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { ListaDoChat } from '../conversas/chat.tsx';
import { comoJson } from '../conversas/tipos.ts';

export const dynamic = 'force-dynamic';

// A lista da Triagem fica no layout, como a de Conversas. O layout não lê a URL: vem a primeira
// página da aba inteira, e a tela busca na hora o estado e a página que estiverem no endereço.
export default async function LayoutTriagem({ children }: { children: ReactNode }) {
  const sessao = await exigirSessao();
  const lista = await listarTriagem(db(), sessao.ctx, relogioDoSistema);
  return (
    <ListaDoChat aba="triagem" listaInicial={comoJson(lista)} permissoes={[...sessao.ctx.permissoes]}>
      {children}
    </ListaDoChat>
  );
}
