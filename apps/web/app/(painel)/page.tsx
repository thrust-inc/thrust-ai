import { redirect } from 'next/navigation';
import { exigirSessao } from '../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

// O painel abre no CHAT: é onde aparece primeiro quem está esperando a equipe.
export default async function Inicio() {
  await exigirSessao();
  redirect('/conversas');
}
