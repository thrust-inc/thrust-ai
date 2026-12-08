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
  const parametros = await searchParams;
  const destino = destinoSeguro(parametros.de);
  const cadastroConcluido = parametros.convite === 'aceito';
  const { sessao, semVinculo } = await lerSessao();
  if (semVinculo) redirect('/sem-acesso');
  if (sessao) redirect(destino);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-10 px-5 py-12">
      <Marca className="text-[2.25rem]" />
      <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="border-b border-border px-6 py-5">
          <h1 className="text-2xl leading-tight">Entrar</h1>
        </div>
        {cadastroConcluido && (
          <p role="status" className="border-b border-border px-6 py-4 text-sm leading-relaxed text-muted-foreground">
            Cadastro concluído. Entre com o seu e-mail e a senha que você criou.
          </p>
        )}
        <Formulario destino={destino} />
      </div>
    </main>
  );
}
