import { redirect } from 'next/navigation';
import { lerSessao } from '../../lib/sessao.ts';
import { BotaoSair } from '../sair.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sem acesso — Thrust' };

export default async function PaginaSemAcesso() {
  const { sessao, semVinculo } = await lerSessao();
  if (sessao) redirect('/');
  if (!semVinculo) redirect('/login');
  return (
    <main>
      <h1>Sem acesso</h1>
      <p>Seu usuário entrou, mas ainda não está ligado a uma empresa no painel. Fale com quem administra o painel.</p>
      <BotaoSair />
    </main>
  );
}
