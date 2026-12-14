'use client';
// Cards de indicadores do topo do Atendimento. Chegam prontos do servidor e são lidos de novo
// a cada 15 s, com a aba visível.
import { useEffect, useState } from 'react';
import type { IndicadoresDoAtendimento } from '@thrust/domain';
import { formatarDuracao, formatarPercentual } from '@/lib/formato';
import { cn } from '@/lib/utils';

const INTERVALO_MS = 15_000;

type Tom = 'neutro' | 'atencao';

function Card({
  rotulo,
  valor,
  legenda,
  tom = 'neutro',
}: {
  rotulo: string;
  valor: string;
  legenda: string;
  tom?: Tom;
}) {
  return (
    <div
      className={cn(
        'min-w-0 space-y-1.5 rounded-xl border bg-card px-4 py-3.5 shadow-soft',
        tom === 'atencao' ? 'border-warning' : 'border-border',
      )}
    >
      <dt className="label-mono truncate text-[0.6875rem] text-muted-foreground">{rotulo}</dt>
      <dd
        className={cn(
          'font-display text-2xl leading-none font-medium tabular-nums',
          tom === 'atencao' && 'text-warning',
        )}
      >
        {valor}
      </dd>
      <dd className="font-mono text-[0.6875rem] leading-snug text-muted-foreground">{legenda}</dd>
    </div>
  );
}

export function Indicadores({ inicial }: { inicial: IndicadoresDoAtendimento }) {
  const [i, setI] = useState(inicial);
  useEffect(() => {
    const ler = async () => {
      if (document.hidden) return;
      const r = await fetch('/api/indicadores').catch(() => null);
      if (r?.ok) setI((await r.json()) as IndicadoresDoAtendimento);
    };
    const intervalo = setInterval(ler, INTERVALO_MS);
    document.addEventListener('visibilitychange', ler);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', ler);
    };
  }, []);

  const esperaLonga = i.aguardandoMaisDe5Min > 0;
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Indicadores de hoje">
      <Card rotulo="Chats hoje" valor={String(i.chatsHoje)} legenda="escreveram hoje" />
      <Card rotulo="Na triagem" valor={String(i.naTriagemHoje)} legenda="escreveram hoje" />
      <Card rotulo="Passaram" valor={String(i.passaramPeloPortaoHoje)} legenda="pelo portão hoje" />
      <Card rotulo="Com a equipe" valor={String(i.comEquipe)} legenda="agora" />
      <Card
        rotulo="Aguardando"
        valor={String(i.aguardandoResposta)}
        legenda={esperaLonga ? `${i.aguardandoMaisDe5Min} há + de 5 min` : 'resposta da equipe'}
        tom={esperaLonga ? 'atencao' : 'neutro'}
      />
      <Card rotulo="Agendados hoje" valor={String(i.agendadosHoje)} legenda="visitas marcadas" />
      <Card rotulo="1ª resposta" valor={formatarDuracao(i.primeiraRespostaSeg)} legenda="mediana de hoje" />
      <Card rotulo="Taxa de resposta" valor={formatarPercentual(i.taxaResposta)} legenda="dos chats de hoje" />
    </dl>
  );
}
