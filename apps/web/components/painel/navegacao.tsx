'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useAvisos } from './avisos.ts';

export type Aba = { href: string; rotulo: string; aviso?: 'handoffs' | 'visitas' | 'indicacoes' };

/**
 * Abas de uma página do painel: a ativa fica sublinhada, e a que tem aviso não visto leva o número.
 * `manter` são os parâmetros do endereço que seguem de uma aba para a outra, como o cliente
 * que a Thrust está gerindo.
 */
export function Abas({ itens, rotulo, manter = [] }: { itens: Aba[]; rotulo: string; manter?: string[] }) {
  const caminho = usePathname();
  const parametros = useSearchParams();
  const mantidos = new URLSearchParams(
    manter.flatMap((nome) => (parametros.has(nome) ? [[nome, parametros.get(nome)!]] : [])),
  );
  const sufixo = mantidos.size > 0 ? `?${mantidos}` : '';
  const avisos = useAvisos();
  return (
    <nav aria-label={rotulo} className="flex items-center gap-1 overflow-x-auto border-b border-border">
      {itens.map((item) => {
        const ativa = caminho.startsWith(item.href);
        const naoVistos = item.aviso ? (avisos?.[item.aviso] ?? 0) : 0;
        return (
          <Link
            key={item.href}
            href={`${item.href}${sufixo}`}
            aria-current={ativa ? 'page' : undefined}
            className={cn(
              '-mb-px flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-[0.95rem] tracking-tight whitespace-nowrap transition-colors',
              ativa
                ? 'border-foreground font-medium text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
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
          </Link>
        );
      })}
    </nav>
  );
}
