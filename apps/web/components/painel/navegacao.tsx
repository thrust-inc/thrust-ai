'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

export type ItemDeNavegacao = { href: string; rotulo: string };

/** Navegação do topo do painel, com o sublinhado que cresce no hover, como no site. */
export function Navegacao({ itens }: { itens: ItemDeNavegacao[] }) {
  const caminho = usePathname();
  return (
    <nav aria-label="Principal" className="flex items-center gap-6 overflow-x-auto md:gap-8">
      {itens.map((item) => {
        const ativo = item.href === '/' ? caminho === '/' : caminho.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={ativo ? 'page' : undefined}
            className={cn(
              'group relative py-1 text-[0.95rem] tracking-tight whitespace-nowrap transition-colors hover:text-foreground',
              ativo ? 'text-foreground' : 'text-foreground/60',
            )}
          >
            {item.rotulo}
            <span
              aria-hidden="true"
              className={cn(
                'absolute inset-x-0 -bottom-0.5 h-px origin-left bg-foreground transition-transform duration-300 group-hover:scale-x-100',
                ativo ? 'scale-x-100' : 'scale-x-0',
              )}
            />
          </Link>
        );
      })}
    </nav>
  );
}
