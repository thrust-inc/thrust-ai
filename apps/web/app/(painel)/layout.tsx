import type { ReactNode } from 'react';
import { exigirSessao } from '../../lib/sessao.ts';
import { BotaoSair } from '../sair.tsx';

export const dynamic = 'force-dynamic';

// O layout mostra quem está logado, mas não é ele que protege as páginas: cada página chama
// exigirSessao(), porque o layout não roda de novo a cada navegação.
export default async function LayoutPainel({ children }: { children: ReactNode }) {
  const sessao = await exigirSessao();
  return (
    <>
      <header>
        <span>{sessao.nome}</span> <BotaoSair />
      </header>
      {children}
    </>
  );
}
