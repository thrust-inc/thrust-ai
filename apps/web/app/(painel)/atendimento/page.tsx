import { redirect } from 'next/navigation';
import { exigirSessao } from '../../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

// O Atendimento abre nas conversas: é onde aparece primeiro quem está esperando a equipe.
export default async function Atendimento() {
  await exigirSessao();
  redirect('/atendimento/conversas');
}
