'use client';
// Uma linha por lead, com a etapa e o próximo passo. Clicar no nome abre ao lado o mesmo painel do
// CHAT. O filtro é aplicado na tela, sobre a lista que já chegou.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { EtapaDoLead } from '@thrust/domain';
import { Ponto } from '@/components/painel/ponto';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { PainelDoLead } from '../conversas/painel-do-lead.tsx';
import type { LeadDaTela } from '../conversas/tipos.ts';

export type LinhaDeLead = {
  id: string;
  conversaId: string;
  nome: string;
  telefone: string;
  produto: string | null;
  etapa: EtapaDoLead;
  rotuloEtapa: string;
  /** Qualificado em qualquer etapa: o filtro mostra também quem já tem visita ou já visitou. */
  qualificado: boolean;
  /** A conversa está com a equipe, em qualquer etapa. */
  comEquipe: boolean;
  /** Por que a conversa foi para o especialista da última vez. */
  motivo: string | null;
  quandoPassou: string | null;
  passo: { texto: string; atencao: boolean };
};

type Filtro = 'todos' | 'equipe' | EtapaDoLead;
const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'equipe', rotulo: 'Dependem da equipe' },
  { id: 'em_conversa', rotulo: 'Em conversa' },
  { id: 'qualificado', rotulo: 'Qualificado' },
  { id: 'com_especialista', rotulo: 'Com especialista' },
  { id: 'com_visita', rotulo: 'Com visita' },
  { id: 'visitou', rotulo: 'Já visitou' },
  { id: 'para_indicar', rotulo: 'Para indicar' },
];
/**
 * Dois filtros olham além da etapa: "Qualificado" mostra os qualificados com e sem visita, e "Com
 * especialista", toda conversa que está com a equipe.
 */
function passa(l: LinhaDeLead, f: Filtro): boolean {
  if (f === 'todos') return true;
  if (f === 'equipe') return l.passo.atencao;
  if (f === 'qualificado') return l.qualificado;
  if (f === 'com_especialista') return l.comEquipe;
  return l.etapa === f;
}

export function ListaDeLeads({ leads }: { leads: LinhaDeLead[] }) {
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const aberto = leads.find((l) => l.id === abertoId);
  const visiveis = leads.filter((l) => passa(l, filtro));
  const dados = useDadosDoLead(aberto?.conversaId ?? null);

  return (
    <div className="relative flex min-h-[30rem] overflow-hidden rounded-2xl border border-border bg-card shadow-soft md:h-[calc(100dvh-10.5rem)]">
      <section aria-label="Leads" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          role="group"
          aria-label="Filtrar leads"
          className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-4 py-3 sm:px-6"
        >
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={f.id === filtro}
              onClick={() => setFiltro(f.id)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs tracking-tight transition-colors',
                f.id === filtro
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border text-foreground/70 hover:bg-surface hover:text-foreground',
              )}
            >
              {f.rotulo}
              <span className="tabular-nums opacity-70">{leads.filter((l) => passa(l, f.id)).length}</span>
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {visiveis.length === 0 ? (
            <p className="px-6 py-14 text-center text-sm text-muted-foreground">
              {leads.length === 0 ? 'Nenhum lead ainda.' : 'Nenhum lead neste filtro.'}
            </p>
          ) : (
            <Table className="min-w-[44rem]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[22%] pl-4 sm:pl-6">Lead</TableHead>
                  <TableHead className="w-[18%]">Etapa</TableHead>
                  <TableHead className="w-[25%]">Próximo passo</TableHead>
                  <TableHead>Motivo da passagem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiveis.map((l) => (
                  <TableRow key={l.id} className={cn('align-top', l.id === abertoId && 'bg-surface')}>
                    <TableCell className="pl-4 whitespace-normal sm:pl-6">
                      <button
                        type="button"
                        aria-pressed={l.id === abertoId}
                        onClick={() => setAbertoId(l.id === abertoId ? null : l.id)}
                        className="cursor-pointer text-left font-semibold underline-offset-4 hover:underline"
                      >
                        {l.nome}
                      </button>
                      <p className="text-xs text-muted-foreground">{l.produto ?? 'Sem produto'}</p>
                    </TableCell>
                    <TableCell className="whitespace-normal">{l.rotuloEtapa}</TableCell>
                    <TableCell className="whitespace-normal">
                      <span className="flex gap-2">
                        <Ponto
                          tom={l.passo.atencao ? 'atencao' : 'apagado'}
                          pulsando={false}
                          className="mt-[0.4375rem]"
                        />
                        {l.passo.texto}
                      </span>
                    </TableCell>
                    <TableCell className="pr-4 whitespace-normal sm:pr-6">
                      {l.motivo ? (
                        <>
                          <p className="line-clamp-2">{l.motivo}</p>
                          {/* O tempo pode virar o minuto entre o servidor e o navegador. */}
                          <p className="text-xs text-muted-foreground" suppressHydrationWarning>
                            {l.quandoPassou}
                          </p>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </section>
      {aberto && (
        <PainelDoLead
          titulo={aberto.nome}
          lead={dados}
          fechar={() => setAbertoId(null)}
          rodape={
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-xs text-muted-foreground">{aberto.telefone}</span>
              <Button asChild size="sm">
                <Link href={`/atendimento/conversas/${aberto.conversaId}`}>Abrir conversa</Link>
              </Button>
            </div>
          }
        />
      )}
    </div>
  );
}

/** Os dados do lead aberto. Nulo enquanto os dele não chegam. */
function useDadosDoLead(conversaId: string | null): LeadDaTela | null {
  const [lido, setLido] = useState<{ conversaId: string; lead: LeadDaTela } | null>(null);
  useEffect(() => {
    if (!conversaId) return;
    const pedido = new AbortController();
    fetch(`/api/conversas/${conversaId}/lead`, { signal: pedido.signal })
      .then(async (r) => {
        if (r.ok) setLido({ conversaId, lead: ((await r.json()) as { lead: LeadDaTela }).lead });
      })
      .catch(() => null);
    return () => pedido.abort();
  }, [conversaId]);
  return lido && lido.conversaId === conversaId ? lido.lead : null;
}
