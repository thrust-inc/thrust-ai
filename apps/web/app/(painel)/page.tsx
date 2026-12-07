import { exigirSessao } from '../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

export default async function Inicio() {
  const sessao = await exigirSessao();
  return (
    <main className="max-w-2xl space-y-4">
      <p className="label-mono text-muted-foreground">Módulo de atendimento</p>
      <h1 className="text-4xl leading-[1.02] md:text-5xl">Olá, {sessao.nome.split(' ')[0]}.</h1>
      <p className="text-lg leading-relaxed text-muted-foreground">
        As conversas, as visitas e os leads qualificados aparecem aqui conforme as telas do painel entram.
      </p>
    </main>
  );
}
