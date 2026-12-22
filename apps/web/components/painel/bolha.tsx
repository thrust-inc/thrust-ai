import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Bolha de conversa. "nosso" é o lado de quem está na tela (preto, à direita) e "deles" é
 * o outro lado (cinza, à esquerda). No CHAT o nosso lado é o agente e a equipe; no
 * simulador, a pessoa faz o papel do lead, então o nosso lado é o lead.
 */
export function Bolha({
  lado,
  rodape,
  anexo,
  opcoes,
  children,
}: {
  lado: 'nosso' | 'deles';
  rodape?: ReactNode;
  /** Imagem ou áudio da mensagem, acima do texto. */
  anexo?: ReactNode;
  /** Os botões ou a lista que saíram com a mensagem, abaixo do texto. */
  opcoes?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex max-w-[88%] animate-feed-in flex-col gap-1',
        lado === 'nosso' ? 'items-end self-end' : 'items-start self-start',
      )}
    >
      {anexo}
      <p
        className={cn(
          'rounded-xl px-3 py-1.5 text-[13px] leading-snug whitespace-pre-wrap',
          lado === 'nosso' ? 'bg-foreground text-background' : 'bg-surface-strong',
        )}
      >
        {children}
      </p>
      {opcoes}
      {rodape && <span className="text-[11px] text-muted-foreground">{rodape}</span>}
    </div>
  );
}

/** Três pontos pulsando: há um turno do agente rodando. */
export function Digitando({ lado = 'deles' }: { lado?: 'nosso' | 'deles' }) {
  return (
    <span
      role="status"
      aria-label="Agente digitando"
      className={cn(
        'flex w-fit gap-1 rounded-xl bg-foreground px-3 py-2.5',
        lado === 'nosso' ? 'self-end' : 'self-start',
      )}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 animate-pulse-dot rounded-full bg-background"
          style={{ animationDelay: `${i * 0.2}s` }}
        />
      ))}
    </span>
  );
}
