import type { ReactNode } from 'react';
import Link from 'next/link';
import { Marca } from '@/components/painel/marca';
import { Navegacao, type ItemDeNavegacao } from '@/components/painel/navegacao';
import { Toaster } from '@/components/ui/sonner';
import { exigirSessao } from '../../lib/sessao.ts';
import { simuladorAtivo } from '../../lib/simulador.ts';
import { BotaoSair } from '../sair.tsx';

export const dynamic = 'force-dynamic';

// O layout mostra quem está logado, mas não é ele que protege as páginas: cada página chama
// exigirSessao(), porque o layout não roda de novo a cada navegação.
export default async function LayoutPainel({ children }: { children: ReactNode }) {
  const sessao = await exigirSessao();
  const itens: ItemDeNavegacao[] = [
    { href: '/conversas', rotulo: 'Conversas', aviso: 'handoffs' },
    { href: '/visitas', rotulo: 'Visitas', aviso: 'visitas' },
    { href: '/leads', rotulo: 'Leads' },
  ];
  if (simuladorAtivo()) itens.push({ href: '/simulador', rotulo: 'Simulador' });

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto grid h-16 w-full max-w-[82rem] grid-cols-[auto_1fr_auto] items-center gap-6 px-5 md:gap-10 md:px-10">
          <Link href="/conversas" aria-label="Thrust — conversas" className="transition-opacity hover:opacity-80">
            <Marca />
          </Link>
          <Navegacao itens={itens} />
          <div className="flex items-center gap-4">
            <span className="hidden max-w-48 truncate text-sm text-muted-foreground sm:inline">{sessao.nome}</span>
            <BotaoSair />
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-[82rem] flex-1 px-5 py-8 md:px-10 md:py-10">{children}</div>
      <Toaster />
    </div>
  );
}
