import { redirect } from 'next/navigation';
import { destinoSeguro } from '../../lib/destino.ts';
import { lerSessao } from '../../lib/sessao.ts';
import { Marca } from '@/components/painel/marca';
import { Formulario } from './formulario.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Entrar — Thrust' };

export default async function PaginaLogin({
  searchParams,
}: {
  searchParams: Promise<{ [chave: string]: string | string[] | undefined }>;
}) {
  const destino = destinoSeguro((await searchParams).de);
  const { sessao, semVinculo } = await lerSessao();
  if (semVinculo) redirect('/sem-acesso');
  if (sessao) redirect(destino);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-5 py-12">
      <Marca className="text-[2.25rem]" />
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="space-y-1.5 border-b border-border px-6 py-5">
          <p className="label-mono text-muted-foreground">Módulo de atendimento</p>
          <h1 className="text-2xl leading-tight">Entrar no painel</h1>
        </div>
        <Formulario destino={destino} />
      </div>
    </main>
  );
}
