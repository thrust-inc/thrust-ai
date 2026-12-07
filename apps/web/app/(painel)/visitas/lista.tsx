'use client';
// Lista de visitas. Abrir uma linha mostra os detalhes e, se a visita era nova, marca o
// aviso dela como visto.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { EVENTO_AVISOS } from '@/components/painel/navegacao';
import { Ponto } from '@/components/painel/ponto';
import { Badge } from '@/components/ui/badge';
import { formatarDataHora, formatarTelefone } from '@/lib/formato';
import { cn } from '@/lib/utils';

export type VisitaDaTela = {
  id: string;
  conversaId: string;
  lead: { id: string; nome: string | null; telefone: string | null };
  produto: string;
  fusoHorario: string;
  dataHora: string;
  status: 'agendada' | 'realizada' | 'nao_compareceu' | 'cancelada' | 'sem_resultado';
  nova: boolean;
  outrasNoMesmoHorario: number;
  agendadaEm: string;
};

const ROTULO_STATUS: Record<VisitaDaTela['status'], string> = {
  agendada: 'Agendada',
  realizada: 'Realizada',
  nao_compareceu: 'Não compareceu',
  cancelada: 'Cancelada',
  sem_resultado: 'Sem resultado',
};

const COLUNAS = 'grid grid-cols-[1.25rem_minmax(0,1.4fr)_minmax(0,1fr)_9.5rem] items-center gap-3 px-4 sm:px-6';

export function ListaDeVisitas({ visitas }: { visitas: VisitaDaTela[] }) {
  const router = useRouter();
  const [aberta, setAberta] = useState<string | null>(null);
  // Visitas abertas nesta tela: o destaque some na hora, sem esperar o servidor.
  const [vistas, setVistas] = useState<ReadonlySet<string>>(new Set());

  async function abrir(v: VisitaDaTela) {
    setAberta(aberta === v.id ? null : v.id);
    if (!v.nova || vistas.has(v.id)) return;
    setVistas(new Set(vistas).add(v.id));
    const r = await fetch(`/api/visitas/${v.id}/vista`, { method: 'POST' }).catch(() => null);
    if (!r?.ok) return;
    window.dispatchEvent(new Event(EVENTO_AVISOS));
    router.refresh();
  }

  if (visitas.length === 0) {
    return <p className="px-6 py-14 text-center text-sm text-muted-foreground">Nenhuma visita marcada ainda.</p>;
  }

  return (
    <div>
      <div className={cn(COLUNAS, 'label-mono border-b border-border py-2.5 text-muted-foreground')}>
        <span />
        <span>Lead</span>
        <span>Quando</span>
        <span className="text-right">Situação</span>
      </div>
      <ul className="divide-y divide-border">
        {visitas.map((v) => {
          const nova = v.nova && !vistas.has(v.id);
          const expandida = aberta === v.id;
          return (
            <li key={v.id} className={cn('transition-colors', nova && 'bg-warning-surface/50')}>
              <button
                type="button"
                onClick={() => abrir(v)}
                aria-expanded={expandida}
                className={cn(COLUNAS, 'w-full cursor-pointer py-3.5 text-left hover:bg-surface/60')}
              >
                <span className="flex justify-center">{nova && <Ponto tom="atencao" />}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{v.lead.nome ?? 'Lead sem nome'}</span>
                  <span className="block truncate text-xs text-muted-foreground">{v.produto}</span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm tabular-nums">
                    {formatarDataHora(v.dataHora, v.fusoHorario)}
                  </span>
                  {v.outrasNoMesmoHorario > 0 && (
                    <span className="block truncate text-xs text-warning">2ª visita neste horário</span>
                  )}
                </span>
                <span className="flex items-center justify-end gap-2">
                  {nova ? <Badge variant="warning">Nova</Badge> : <Badge>{ROTULO_STATUS[v.status]}</Badge>}
                  <ChevronDown
                    strokeWidth={1.5}
                    className={cn('size-4 text-muted-foreground transition-transform', expandida && 'rotate-180')}
                  />
                </span>
              </button>
              {expandida && (
                <dl className="grid animate-feed-in gap-x-8 gap-y-3 border-t border-border bg-surface/40 px-4 py-4 text-sm sm:grid-cols-3 sm:px-6 sm:pl-[3.25rem]">
                  <div>
                    <dt className="label-mono text-muted-foreground">Telefone</dt>
                    <dd className="font-mono text-[13px]">{formatarTelefone(v.lead.telefone)}</dd>
                  </div>
                  <div>
                    <dt className="label-mono text-muted-foreground">Situação</dt>
                    <dd>{ROTULO_STATUS[v.status]}</dd>
                  </div>
                  <div>
                    <dt className="label-mono text-muted-foreground">Marcada em</dt>
                    <dd className="tabular-nums">{formatarDataHora(v.agendadaEm, v.fusoHorario)}</dd>
                  </div>
                </dl>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
