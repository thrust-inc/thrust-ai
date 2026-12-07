import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Junta classes do Tailwind, com a última ganhando quando duas disputam a mesma propriedade. */
export function cn(...classes: ClassValue[]): string {
  return twMerge(clsx(classes));
}
