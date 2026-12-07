import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Faixa de números lado a lado, separados por linhas: rótulo pequeno em cima, valor embaixo. */
export function FaixaMetricas({
  itens,
  className,
}: {
  itens: { rotulo: string; valor: ReactNode }[];
  className?: string;
}) {
  return (
    <dl
      className={cn('grid divide-x divide-border', className)}
      style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }}
    >
      {itens.map((item) => (
        <div key={item.rotulo} className="min-w-0 space-y-0.5 px-4 py-3 sm:px-6 sm:py-4">
          <dt className="label-mono truncate text-muted-foreground">{item.rotulo}</dt>
          <dd className="font-display text-xl font-normal tabular-nums">{item.valor}</dd>
        </div>
      ))}
    </dl>
  );
}
