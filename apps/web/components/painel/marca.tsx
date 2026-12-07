import { cn } from '@/lib/utils';

/** A palavra "thrust" como aparece no site: Funnel Display minúscula, bem fechada. */
export function Marca({ className }: { className?: string }) {
  return (
    <span className={cn('font-display text-[1.7rem] leading-none font-normal tracking-[-0.045em]', className)}>
      thrust
    </span>
  );
}
