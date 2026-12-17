import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Faixa de topo de um painel: avatar redondo, se houver, título, uma linha de estado e, à
 * direita, ações ou um indicador.
 */
export function CabecalhoPainel({
  avatar,
  titulo,
  estado,
  children,
  className,
}: {
  avatar?: ReactNode;
  titulo: ReactNode;
  estado?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex items-center gap-3 border-b border-border px-5 py-4', className)}>
      {avatar && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-normal text-primary-foreground">
          {avatar}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{titulo}</p>
        {estado && <p className="truncate text-xs text-muted-foreground">{estado}</p>}
      </div>
      {children}
    </div>
  );
}
