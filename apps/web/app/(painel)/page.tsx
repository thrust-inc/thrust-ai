import { exigirSessao } from '../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

export default async function Inicio() {
  await exigirSessao();
  return (
    <main>
      <h1>Thrust — módulo de atendimento</h1>
      <p>Painel em construção (etapa 5).</p>
    </main>
  );
}
