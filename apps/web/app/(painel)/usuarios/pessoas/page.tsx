import { notFound } from 'next/navigation';
import { listarPapeis, listarUsuarios, relogioDoSistema } from '@thrust/domain';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { empresaDaPagina, type Parametros } from '../empresa.ts';
import { SeletorDeEmpresa } from '../seletor-empresa.tsx';
import { Pessoas } from './pessoas.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pessoas — Thrust' };

export default async function PaginaPessoas({ searchParams }: { searchParams: Parametros }) {
  const sessao = await exigirSessao();
  if (!sessao.ctx.permissoes.includes('usuarios.gerir')) notFound();
  const { tenantId, opcoes } = await empresaDaPagina(sessao, searchParams);
  const [lista, papeis] = await Promise.all([
    listarUsuarios(db(), sessao.ctx, tenantId, relogioDoSistema),
    listarPapeis(db(), sessao.ctx, tenantId),
  ]);
  if (!lista.ok || !papeis.ok) notFound();

  return (
    <main className="space-y-4">
      <SeletorDeEmpresa atual={tenantId} opcoes={opcoes} />
      <Pessoas
        tenantId={tenantId}
        empresa={lista.tenant.nome}
        papeis={papeis.papeis.map((p) => ({ id: p.id, nome: p.nome }))}
        usuarios={lista.usuarios.map((u) => ({
          userId: u.userId,
          nome: u.nome,
          email: u.email,
          papelId: u.papel.id,
          administrador: u.papel.administrador,
          voce: u.voce,
        }))}
        convites={lista.convites.map((c) => ({
          id: c.id,
          email: c.email,
          nome: c.nome,
          papel: c.papel?.nome ?? null,
          enviadoEm: c.enviadoEm?.toISOString() ?? null,
          expiraEm: c.expiraEm?.toISOString() ?? null,
          expirado: c.expirado,
          falhou: c.falhaEnvio !== null,
          convidadoPor: c.convidadoPor,
        }))}
      />
    </main>
  );
}
