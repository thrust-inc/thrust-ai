import { notFound } from 'next/navigation';
import { listarTenants } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { Empresas } from './empresas.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Empresas — Thrust' };

export default async function PaginaEmpresas() {
  const sessao = await exigirSessao();
  if (!sessao.ctx.permissoes.includes('tenants.gerir')) notFound();
  const tenants = await listarTenants(db(), sessao.ctx);

  return (
    <main>
      <Empresas
        empresas={tenants.map((t) => ({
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
