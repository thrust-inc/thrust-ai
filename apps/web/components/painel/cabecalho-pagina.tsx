import type { ReactNode } from 'react';

/** Título de página do painel: rótulo pequeno, título em Funnel Display e uma linha de apoio. */
export function CabecalhoPagina({
  rotulo,
  titulo,
  children,
}: {
  rotulo: string;
  titulo: string;
  children?: ReactNode;
}) {
  return (
    <div className="max-w-2xl space-y-2">
      <p className="label-mono text-muted-foreground">{rotulo}</p>
      <h1 className="text-3xl leading-[1.05] md:text-4xl">{titulo}</h1>
      {children && <p className="leading-relaxed text-muted-foreground">{children}</p>}
    </div>
  );
}
