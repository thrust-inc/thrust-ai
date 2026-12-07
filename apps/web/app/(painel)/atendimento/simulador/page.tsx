import { notFound } from 'next/navigation';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { simuladorAtivo } from '../../../../lib/simulador.ts';
import { Simulador } from './simulador.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Simulador — Thrust' };

export default async function PaginaSimulador() {
  await exigirSessao();
  if (!simuladorAtivo()) notFound();
  return <Simulador />;
}
