import Link from 'next/link';
import { listarIndicacoesPendentes, listarLeadsQualificados, type MotivoIndicacao } from '@thrust/domain';
import { FaixaMetricas } from '@/components/painel/faixa-metricas';
import { Ponto } from '@/components/painel/ponto';
import { Badge } from '@/components/ui/badge';
import { formatarData, formatarDataHora, formatarTelefone } from '@/lib/formato';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Leads — Thrust' };

// Por que o lead ficou sem produto a indicar (A37). A equipe decide para onde levá-lo.
const ROTULO_MOTIVO: Record<MotivoIndicacao, string> = {
  produto_nao_serve: 'Não se enquadra no produto',
  pediu_outro_produto: 'Pediu outras opções',
  sem_produto: 'Nenhum produto serviu',
};
const COLUNAS_INDICACAO =
  'grid grid-cols-[1.25rem_minmax(0,1.3fr)_minmax(0,1fr)] items-center gap-x-4 gap-y-2 px-4 sm:px-6 md:grid-cols-[1.25rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_8.5rem]';

const ROTULO_INTENCAO: Record<string, string> = { alto: 'Alta', medio: 'Média', baixo: 'Baixa' };

const COLUNAS =
  'grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] items-start gap-x-4 gap-y-2 px-4 sm:px-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_6.5rem]';

export default async function PaginaLeads() {
  const sessao = await exigirSessao();
  const leads = await listarLeadsQualificados(db(), sessao.ctx);
  // A lista de indicação é de quem recebe os avisos.
  const indicacoes = sessao.ctx.permissoes.includes('alertas.ver')
    ? await listarIndicacoesPendentes(db(), sessao.ctx)
    : [];
  const comVisita = leads.filter((l) => l.visitaEm).length;

  return (
    <main className="space-y-6">
      {indicacoes.length > 0 && (
        <section
          aria-labelledby="titulo-indicacoes"
          className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft"
        >
          <header className="space-y-1 border-b border-border px-4 py-4 sm:px-6">
            <h2 id="titulo-indicacoes" className="text-base font-medium">
              Para indicação
            </h2>
            <p className="text-sm text-muted-foreground">
              Leads sem produto a indicar pelo agente. A equipe decide para onde levar cada um.
            </p>
          </header>
          <div className={`${COLUNAS_INDICACAO} label-mono border-b border-border py-2.5 text-muted-foreground`}>
            <span />
            <span>Lead</span>
            <span>Motivo</span>
            <span className="hidden md:block">Marcado em</span>
            <span className="hidden md:block" />
          </div>
          <ul className="divide-y divide-border">
            {indicacoes.map((i) => (
              <li key={i.id} className={`${COLUNAS_INDICACAO} py-3.5 ${i.nova ? 'bg-warning-surface/50' : ''}`}>
                <span className="flex justify-center">{i.nova && <Ponto tom="atencao" />}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{i.lead.nome ?? 'Lead sem nome'}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">
                    {formatarTelefone(i.lead.telefone)}
                  </p>
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="truncate text-sm">{ROTULO_MOTIVO[i.motivo]}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {i.produtoOrigem ? `Chegou por ${i.produtoOrigem}` : 'Chegou sem anúncio de produto'}
                  </p>
                </div>
                <p className="text-sm text-muted-foreground tabular-nums max-md:hidden">
                  {formatarDataHora(i.marcadoEm)}
                </p>
                <p className="max-md:col-span-full max-md:pl-9 md:text-right">
                  <Link
                    href={`/atendimento/conversas/${i.conversaId}`}
                    className="text-sm font-medium underline-offset-4 hover:underline"
                  >
                    Abrir conversa
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <FaixaMetricas
          className="border-b border-border"
          itens={[
            { rotulo: 'Qualificados', valor: leads.length },
            { rotulo: 'Com visita', valor: comVisita },
            { rotulo: 'Sem visita', valor: leads.length - comVisita },
          ]}
        />
        {leads.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-muted-foreground">Nenhum lead qualificado ainda.</p>
        ) : (
          <>
            <div className={`${COLUNAS} label-mono border-b border-border py-2.5 text-muted-foreground`}>
              <span>Lead</span>
              <span>Produto</span>
              <span className="hidden md:block">Visita</span>
              <span className="hidden text-right md:block">Qualificado</span>
            </div>
            <ul className="divide-y divide-border">
              {leads.map((l) => (
                <li key={l.id} className={`${COLUNAS} py-3.5`}>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{l.lead.nome ?? 'Lead sem nome'}</p>
                    <p className="truncate font-mono text-xs text-muted-foreground">
                      {formatarTelefone(l.lead.telefone)}
                    </p>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm">{l.produto}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {l.persona && <Badge>{l.persona}</Badge>}
                      {l.nivelIntencao && (
                        <Badge variant="outline">
                          Intenção {ROTULO_INTENCAO[l.nivelIntencao]?.toLowerCase() ?? l.nivelIntencao}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <p className="text-sm tabular-nums max-md:col-span-2">
                    {l.visitaEm ? (
                      formatarDataHora(l.visitaEm, l.fusoHorario)
                    ) : (
                      <span className="text-muted-foreground">Sem visita marcada</span>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground tabular-nums max-md:hidden md:text-right">
                    {formatarData(l.qualificadoEm, l.fusoHorario)}
                  </p>
                  {l.resumo && (
                    <p className="col-span-full max-w-3xl text-sm leading-relaxed text-muted-foreground">{l.resumo}</p>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
