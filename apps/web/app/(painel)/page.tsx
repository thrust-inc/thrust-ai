import { redirect } from 'next/navigation';
import { exigirSessao } from '../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

// Hoje a plataforma tem um módulo só, e o painel abre nele.
export default async function Inicio() {
  await exigirSessao();
  redirect('/atendimento');
}
