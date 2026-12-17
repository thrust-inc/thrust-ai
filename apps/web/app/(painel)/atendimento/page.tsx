import { redirect } from 'next/navigation';
import { exigirSessao } from '../../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

// O Atendimento abre em Hoje: a fila do que espera a equipe, do mais urgente para o menos.
export default async function Atendimento() {
  await exigirSessao();
  redirect('/atendimento/hoje');
}
