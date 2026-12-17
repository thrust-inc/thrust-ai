import { cn } from '@/lib/utils';

const TOM = {
  neutro: 'bg-primary',
  atencao: 'bg-warning',
  sucesso: 'bg-success',
  apagado: 'bg-border-strong',
} as const;

/** Ponto indicador. Pulsando, diz que algo está acontecendo agora ou espera por alguém. */
export function Ponto({
  tom = 'neutro',
  pulsando = true,
  className,
}: {
  tom?: keyof typeof TOM;
  pulsando?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn('size-1.5 shrink-0 rounded-full', TOM[tom], pulsando && 'animate-pulse-dot', className)}
    />
  );
}
