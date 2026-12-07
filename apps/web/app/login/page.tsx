import { redirect } from 'next/navigation';
import { destinoSeguro } from '../../lib/destino.ts';
import { lerSessao } from '../../lib/sessao.ts';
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
    <main>
      <h1>Thrust — atendimento</h1>
      <Formulario destino={destino} />
    </main>
  );
}
