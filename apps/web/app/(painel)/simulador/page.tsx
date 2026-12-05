import { notFound } from 'next/navigation';
import { simuladorAtivo } from '../../lib/simulador.ts';
import { Simulador } from './simulador.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Simulador — Thrust' };

export default function PaginaSimulador() {
  if (!simuladorAtivo()) notFound();
  return <Simulador />;
}
