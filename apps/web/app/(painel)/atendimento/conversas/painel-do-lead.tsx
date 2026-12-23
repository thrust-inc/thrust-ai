'use client';
// O painel do lead, à direita da conversa: com quem ela está e por quê, o que o lead respondeu ao
// modelo de atendimento e a visita agendada. Em tela larga é uma coluna; em tela estreita, fica por
// cima da conversa.
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatarDataHora } from '@/lib/formato';
import { motivoDaPassagem } from '../leads/passo.ts';
import { ROTULO_STATUS as ROTULO_CONVERSA } from './situacao.ts';
import type { LeadDaTela } from './tipos.ts';

export function PainelDoLead({
  lead,
  fechar,
  titulo = 'Qualificação',
  rodape,
}: {
  lead: LeadDaTela | null;
  fechar: () => void;
  titulo?: string;
  /** Ações, abaixo dos dados. */
  rodape?: ReactNode;
}) {
  const r = lead?.respostas;
  const passagem = lead?.situacao.passagem;

  return (
    <aside
      aria-label="Qualificação do lead"
      className="absolute inset-y-0 right-0 z-20 flex w-[min(20rem,100%)] flex-col border-l border-border bg-card shadow-soft lg:static lg:shadow-none"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <h2 className="min-w-0 truncate text-xl leading-tight">{titulo}</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Fechar" onClick={fechar}>
          <X strokeWidth={1.5} />
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4 text-sm">
        {!lead ? (
          <p className="text-muted-foreground">Carregando…</p>
        ) : (
          <>
            <Secao titulo="Situação">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  {lead.situacao.status === 'com_humano' ? 'Com especialista' : ROTULO_CONVERSA[lead.situacao.status]}
                </span>
                {lead.situacao.qualificado && <Badge variant="success">Qualificado</Badge>}
              </div>
              {passagem && (
                <Campos
                  itens={[
                    ['Motivo', motivoDaPassagem(passagem)],
                    ['Passada', formatarDataHora(passagem.em)],
                  ]}
                />
              )}
            </Secao>
            <Secao titulo={r ? `Respostas · ${r.produto}` : 'Respostas'}>
              {!r ? (
                <Vazio>A conversa não tem produto com modelo de atendimento.</Vazio>
              ) : r.itens.length === 0 ? (
                <Vazio>O lead ainda não respondeu nada.</Vazio>
              ) : (
                <Campos itens={r.itens.map((i) => [i.titulo, i.resposta])} />
              )}
              {r && (
                <p className="text-xs text-muted-foreground">
                  {r.respondidos} de {r.objetivos} respondidos.
                  {r.formulario && ` Formulário: ${r.formulario.replaceAll('_', ' ')}.`}
                </p>
              )}
            </Secao>
            <Secao titulo="Visita">
              {lead.visitas.length === 0 && <Vazio>Nenhuma visita agendada.</Vazio>}
              {lead.visitas.map((v) => (
                <p key={v.id}>
                  {formatarDataHora(v.dataHora, v.fusoHorario)}
                  <span className="text-muted-foreground"> · {v.produto}</span>
                </p>
              ))}
            </Secao>
          </>
        )}
      </div>
      {rodape && <div className="border-t border-border px-5 py-4">{rodape}</div>}
    </aside>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="label-mono text-muted-foreground">{titulo}</h3>
      {children}
    </section>
  );
}

function Campos({ itens }: { itens: [string, ReactNode][] }) {
  if (itens.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      {itens.map(([rotulo, valor]) => (
        <div key={rotulo} className="contents">
          <dt className="text-muted-foreground">{rotulo}</dt>
          <dd className="break-words">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Vazio({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>;
}
