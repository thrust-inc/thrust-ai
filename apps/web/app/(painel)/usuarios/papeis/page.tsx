import { notFound } from 'next/navigation';
import { listarPapeis } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { clienteDaPagina, type Parametros } from '../cliente.ts';
import { SeletorDeCliente } from '../seletor-cliente.tsx';
import { Papeis } from './papeis.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Papéis — Thrust' };

export default async function PaginaPapeis({ searchParams }: { searchParams: Parametros }) {
  const sessao = await exigirSessao();
  if (!sessao.ctx.permissoes.includes('papeis.gerir')) notFound();
  const { tenantId, opcoes } = await clienteDaPagina(sessao, searchParams);
  const r = await listarPapeis(db(), sessao.ctx, tenantId);
  if (!r.ok) notFound();

  return (
    <main className="space-y-4">
      <SeletorDeCliente atual={tenantId} opcoes={opcoes} />
      <Papeis
        tenantId={tenantId}
        disponiveis={r.disponiveis}
        // Ninguém concede o que não possui: as outras permissões aparecem travadas.
        minhas={[...sessao.ctx.permissoes]}
        papeis={r.papeis}
      />
    </main>
  );
}
