'use client';
// Barra lateral da plataforma: a marca, os módulos e, embaixo, quem está logado. Hoje só o
// Atendimento existe; os outros módulos entram na lista de ITENS conforme forem escritos.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MessageSquare, type LucideIcon } from 'lucide-react';
import { BotaoSair } from '@/app/sair';
import { cn } from '@/lib/utils';
import { useAvisos, type Avisos } from './avisos.ts';
import { Marca } from './marca.tsx';

type Item = { href: string; rotulo: string; icone: LucideIcon; aviso?: keyof Avisos };

const ITENS: Item[] = [{ href: '/atendimento', rotulo: 'Atendimento', icone: MessageSquare, aviso: 'total' }];

/** Iniciais de até duas palavras do nome: "Júlia da Equipe" vira "JE". */
function iniciais(nome: string): string {
  const palavras = nome.trim().split(/\s+/).filter(Boolean);
  const letras = [palavras[0], palavras.length > 1 ? palavras[palavras.length - 1] : undefined];
  return letras.map((p) => p?.[0]?.toUpperCase() ?? '').join('') || '?';
}

function Logo() {
  return (
    <Link
      href="/atendimento"
      aria-label="Thrust — início"
      className="flex items-center gap-2.5 transition-opacity hover:opacity-80"
    >
      <img src="/icon.svg" alt="" className="size-8 rounded-lg" />
      <Marca className="text-[1.5rem]" />
    </Link>
  );
}

function Modulos({ horizontal = false }: { horizontal?: boolean }) {
  const caminho = usePathname();
  const avisos = useAvisos();
  return (
    <nav aria-label="Módulos" className={cn('flex gap-1', horizontal ? 'items-center' : 'flex-col')}>
      {ITENS.map((item) => {
        const ativo = caminho.startsWith(item.href);
        const naoVistos = item.aviso ? (avisos?.[item.aviso] ?? 0) : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={ativo ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-[0.95rem] tracking-tight transition-colors',
              ativo
                ? 'bg-primary text-primary-foreground'
                : 'text-foreground/70 hover:bg-surface hover:text-foreground',
            )}
          >
            <item.icone strokeWidth={1.5} className="size-[1.125rem] shrink-0" />
            <span className="flex-1 truncate">{item.rotulo}</span>
            {naoVistos > 0 && (
              <span
                className={cn(
                  'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-medium tabular-nums',
                  ativo ? 'bg-primary-foreground/15 text-primary-foreground' : 'bg-surface-strong text-foreground',
                )}
                aria-label={`${naoVistos} ${naoVistos === 1 ? 'aviso não visto' : 'avisos não vistos'}`}
              >
                {naoVistos}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function BarraLateral({ nome, email }: { nome: string; email: string }) {
  return (
    <>
      {/* Telas pequenas: a barra vira uma faixa no topo. */}
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-4 border-b border-border bg-background/85 px-4 backdrop-blur-md md:hidden">
        <Logo />
        <div className="flex items-center gap-2">
          <Modulos horizontal />
          <BotaoSair />
        </div>
      </header>

      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-background md:flex">
        <div className="px-5 py-5">
          <Logo />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2">
          <Modulos />
        </div>
        <div className="flex items-center gap-3 border-t border-border px-4 py-4">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-[0.8125rem] font-medium">
            {iniciais(nome)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{nome}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </div>
          <BotaoSair />
        </div>
      </aside>
    </>
  );
}
