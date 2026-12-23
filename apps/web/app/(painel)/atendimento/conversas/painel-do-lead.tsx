'use client';
// O painel do lead, à direita da conversa: com quem ela está e por quê, o que o lead respondeu ao
// modelo de atendimento e a visita agendada. Em tela larga é uma coluna; em tela estreita, fica por
// cima da conversa. O que a agente de antes dos modelos preencheu aparece no fim, só quando existe.
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatarDataHora } from '@/lib/formato';
import { motivoDaPassagem } from '../leads/passo.ts';
import { ROTULO_STATUS as ROTULO_CONVERSA } from './situacao.ts';
import type { LeadDaTela } from './tipos.ts';

const ROTULO_FINALIDADE: Record<string, string> = {
  morar: 'Morar',
  investir: 'Investir',
  base_na_cidade: 'Base na cidade',
  uso_misto: 'Uso misto',
};
const ROTULO_USO: Record<string, string> = {
  moradia: 'Moradia',
  locacao_tradicional: 'Locação tradicional',
  locacao_temporada: 'Locação por temporada',
};
const ROTULO_PAGAMENTO: Record<string, string> = {
  a_vista: 'À vista',
  financiado: 'Financiado',
  a_definir: 'A definir',
};
const ROTULO_INTENCAO: Record<string, string> = { alto: 'Alta', medio: 'Média', baixo: 'Baixa' };

const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const simNao = (v: boolean) => (v ? 'Sim' : 'Não');

function renda(d: NonNullable<LeadDaTela['dados']>): string | null {
  if (d.renda !== null) return reais(d.renda);
  if (d.rendaMinSm !== null || d.rendaMaxSm !== null) {
    const faixa = [d.rendaMinSm, d.rendaMaxSm].filter((v) => v !== null).join(' a ');
    return `${faixa} salários mínimos`;
  }
  return d.rendaRecusada ? 'Prefere não informar' : null;
}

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
  const d = lead?.dados;
  const dados: [string, ReactNode][] = d
    ? [
        ['Finalidade', d.finalidade && ROTULO_FINALIDADE[d.finalidade]],
        ['Uso pretendido', d.usoPretendido && ROTULO_USO[d.usoPretendido]],
        ['Para quem', d.paraQuem],
        ['Motivação', d.motivacao],
        ['Onde mora hoje', d.situacaoMoradia],
        ['Regiões', d.regioes.length > 0 && d.regioes.join(', ')],
        ['Renda', renda(d)],
        ['Parcela', d.parcela !== null && reais(d.parcela)],
        ['Prazo', d.prazoMeses !== null && `${d.prazoMeses} meses`],
        ['Pagamento', d.formaPagamento && ROTULO_PAGAMENTO[d.formaPagamento]],
        ['FGTS ou entrada', d.fgtsOuEntrada],
        ['Decide junto com', d.quemDecideJunto],
        ['Financiamento', d.financiamento],
        ['Tem imóvel', d.possuiImovel !== null && simNao(d.possuiImovel)],
      ]
    : [];
  const preenchidos = dados.filter(([, v]) => v);
  // De antes dos modelos de atendimento: a qualificação que a agente escreveu, com resumo ou campos.
  const antigas = (lead?.qualificacoes ?? []).flatMap((q) => {
    const campos = (
      [
        ['Persona', q.persona],
        ['Intenção', q.nivelIntencao && ROTULO_INTENCAO[q.nivelIntencao]],
        ['Tipologia', q.tipologia],
        ['Valoriza', q.valoriza],
        ['Objeções', q.objecoes.length > 0 && q.objecoes.join('; ')],
        ['Verificar', q.pontosVerificar.length > 0 && q.pontosVerificar.join('; ')],
        ['Abordagem', q.abordagemSugerida],
        ['Sem contorno', q.requisitosSemContorno.length > 0 && q.requisitosSemContorno.join('; ')],
      ] satisfies [string, ReactNode][]
    ).filter(([, v]) => v);
    return q.resumo || campos.length > 0 ? [{ ...q, campos }] : [];
  });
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
            {(preenchidos.length > 0 || antigas.length > 0) && (
              <Secao titulo="Antes dos modelos de atendimento">
                <Campos itens={preenchidos} />
                {antigas.map((q) => (
                  <div key={q.id} className="space-y-2">
                    <span className="font-medium">{q.produto}</span>
                    {q.resumo && <p className="leading-relaxed">{q.resumo}</p>}
                    <Campos itens={q.campos} />
                  </div>
                ))}
              </Secao>
            )}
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
