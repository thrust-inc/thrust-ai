'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

export type ItemDeNavegacao = { href: string; rotulo: string; aviso?: 'handoffs' | 'visitas' };
type Avisos = { handoffs: number; visitas: number };

/** De quanto em quanto tempo o contador de avisos é lido (A18: polling de 3 a 5 s). */
const INTERVALO_AVISOS_MS = 5000;
/** A tela que marcou um aviso como visto dispara este evento, e o contador é lido na hora. */
export const EVENTO_AVISOS = 'thrust:avisos';

function useAvisos(): Avisos | null {
  const [avisos, setAvisos] = useState<Avisos | null>(null);
  useEffect(() => {
    let ativo = true;
    const ler = async () => {
      if (document.hidden) return;
      const r = await fetch('/api/avisos').catch(() => null);
      if (ativo && r?.ok) setAvisos((await r.json()) as Avisos);
    };
    void ler();
    const intervalo = setInterval(ler, INTERVALO_AVISOS_MS);
    window.addEventListener(EVENTO_AVISOS, ler);
    document.addEventListener('visibilitychange', ler);
    return () => {
      ativo = false;
      clearInterval(intervalo);
      window.removeEventListener(EVENTO_AVISOS, ler);
      document.removeEventListener('visibilitychange', ler);
    };
  }, []);
  return avisos;
}

/** Navegação do topo do painel, com o sublinhado que cresce no hover, como no site. */
export function Navegacao({ itens }: { itens: ItemDeNavegacao[] }) {
  const caminho = usePathname();
  const avisos = useAvisos();
  return (
    <nav aria-label="Principal" className="flex items-center gap-6 overflow-x-auto md:gap-8">
      {itens.map((item) => {
        const ativo = item.href === '/' ? caminho === '/' : caminho.startsWith(item.href);
        const naoVistos = item.aviso ? (avisos?.[item.aviso] ?? 0) : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={ativo ? 'page' : undefined}
            className={cn(
              'group relative flex items-center gap-2 py-1 text-[0.95rem] tracking-tight whitespace-nowrap transition-colors hover:text-foreground',
              ativo ? 'text-foreground' : 'text-foreground/60',
            )}
          >
            {item.rotulo}
            {naoVistos > 0 && (
              <span
                className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-medium text-primary-foreground tabular-nums"
                aria-label={`${naoVistos} ${naoVistos === 1 ? 'aviso não visto' : 'avisos não vistos'}`}
              >
                {naoVistos}
              </span>
            )}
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
