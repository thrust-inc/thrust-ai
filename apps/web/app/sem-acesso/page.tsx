import { redirect } from 'next/navigation';
import { lerSessao } from '../../lib/sessao.ts';
import { Marca } from '@/components/painel/marca';
import { BotaoSair } from '../sair.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sem acesso — Thrust' };

export default async function PaginaSemAcesso() {
  const { sessao, semVinculo } = await lerSessao();
  if (sessao) redirect('/');
  if (!semVinculo) redirect('/login');
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-5 py-12">
      <Marca className="text-[2.25rem]" />
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card px-6 py-6 shadow-soft">
        <h1 className="text-2xl leading-tight">Sem acesso</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Seu usuário entrou, mas ainda não está ligado a uma empresa no painel. Fale com quem administra o painel.
        </p>
        <BotaoSair comTexto />
      </div>
    </main>
  );
}
