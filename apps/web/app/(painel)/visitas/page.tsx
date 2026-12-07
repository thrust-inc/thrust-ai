import { listarVisitas } from '@thrust/domain';
import { CabecalhoPagina } from '@/components/painel/cabecalho-pagina';
import { FaixaMetricas } from '@/components/painel/faixa-metricas';
import { db } from '../../../lib/db.ts';
import { exigirSessao } from '../../../lib/sessao.ts';
import { ListaDeVisitas, type VisitaDaTela } from './lista.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Visitas — Thrust' };

export default async function PaginaVisitas() {
  const sessao = await exigirSessao();
  const visitas = await listarVisitas(db(), sessao.ctx);
  const daTela: VisitaDaTela[] = visitas.map((v) => ({
    id: v.id,
    conversaId: v.conversaId,
    lead: v.lead,
    produto: v.produto,
    fusoHorario: v.fusoHorario,
    dataHora: v.dataHora.toISOString(),
    status: v.status,
    nova: v.nova,
    outrasNoMesmoHorario: v.outrasNoMesmoHorario,
    agendadaEm: v.agendadaEm.toISOString(),
  }));
  const agendadas = visitas.filter((v) => v.status === 'agendada').length;

  return (
    <main className="space-y-8">
      <CabecalhoPagina rotulo="Visitas" titulo="Quem vem ao plantão.">
        As visitas novas ficam destacadas até alguém da equipe abrir.
      </CabecalhoPagina>
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <FaixaMetricas
          className="border-b border-border"
          itens={[
            { rotulo: 'Novas', valor: visitas.filter((v) => v.nova).length },
            { rotulo: 'Agendadas', valor: agendadas },
            { rotulo: 'Total', valor: visitas.length },
          ]}
        />
        <ListaDeVisitas visitas={daTela} />
      </section>
    </main>
  );
}
