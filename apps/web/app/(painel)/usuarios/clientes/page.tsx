import { notFound } from 'next/navigation';
import { listarTenants } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { Clientes } from './clientes.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Clientes — Thrust' };

export default async function PaginaClientes() {
  const sessao = await exigirSessao();
  if (!sessao.ctx.permissoes.includes('tenants.gerir')) notFound();
  const tenants = await listarTenants(db(), sessao.ctx);

  return (
    <main>
      <Clientes
        clientes={tenants.map((t) => ({
          id: t.id,
          nome: t.nome,
          tipo: t.tipo,
          usuarios: t.usuarios,
          convitesPendentes: t.convitesPendentes,
        }))}
      />
    </main>
  );
}
