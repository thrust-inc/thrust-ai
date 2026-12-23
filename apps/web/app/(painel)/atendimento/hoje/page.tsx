import Link from 'next/link';
import {
  contarComAgente,
  indicadoresDoAtendimento,
  listarPendencias,
  listarVisitas,
  relogioDoSistema,
} from '@thrust/domain';
import { Atualizar } from '@/components/painel/atualizar';
import { Ponto } from '@/components/painel/ponto';
import { Button } from '@/components/ui/button';
import { diasAte } from '@/lib/dia';
import { formatarHora, formatarTelefone } from '@/lib/formato';
import { cn } from '@/lib/utils';
import { db } from '../../../../lib/db.ts';
import { modelos } from '../../../../lib/modelos.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { Confirmacao } from '../visitas/confirmacao.tsx';
import { itemDaFila } from './fila.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hoje — Thrust' };

const CARD = 'overflow-hidden rounded-2xl border border-border bg-card shadow-soft';

export default async function PaginaHoje() {
  const sessao = await exigirSessao();
  const agora = relogioDoSistema.agora();
  const [pendencias, visitas, comAgente, doDia] = await Promise.all([
    listarPendencias(db(), sessao.ctx, relogioDoSistema, modelos()),
    listarVisitas(db(), sessao.ctx),
    contarComAgente(db(), sessao.ctx, relogioDoSistema),
    indicadoresDoAtendimento(db(), sessao.ctx, relogioDoSistema),
  ]);
  const proximas = visitas
    .filter((v) => v.status === 'agendada' && v.dataHora > agora)
    .sort((a, b) => a.dataHora.getTime() - b.dataHora.getTime());
  const dias = [
    { titulo: 'Hoje', visitas: proximas.filter((v) => diasAte(v.dataHora, agora, v.fusoHorario) === 0) },
    { titulo: 'Amanhã', visitas: proximas.filter((v) => diasAte(v.dataHora, agora, v.fusoHorario) === 1) },
  ].filter((d) => d.visitas.length > 0);

  return (
    <main className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Atualizar />
      <section aria-labelledby="titulo-fila" className={CARD}>
        <header className="border-b border-border px-4 py-4 sm:px-6">
          <h2 id="titulo-fila" className="text-xl leading-7">
            Quem precisa da equipe
          </h2>
          <p className="text-sm text-muted-foreground">O mais urgente primeiro. Resolvido, sai da lista.</p>
        </header>
        {pendencias.length === 0 ? (
          <p className="px-6 py-14 text-center text-sm text-muted-foreground">Ninguém espera a equipe agora.</p>
        ) : (
          <ul className="divide-y divide-border">
            {pendencias.map((p) => {
              const item = itemDaFila(p, agora);
              return (
                <li
                  key={`${p.tipo}:${'visitaId' in p ? p.visitaId : p.conversaId}:${p.quando.getTime()}`}
                  className={cn(
                    'grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:grid-cols-[6.5rem_minmax(0,1fr)_auto] sm:px-6',
                    (p.tipo === 'responder' || p.tipo === 'marcar') && 'bg-warning-surface/50',
                  )}
                >
                  <div>
                    <p className="flex items-center gap-2 font-display text-xl leading-6 font-medium whitespace-nowrap tabular-nums">
                      {item.tempo}
                      {item.urgente && <Ponto tom="atencao" pulsando={false} />}
                    </p>
                    <p className="text-xs text-muted-foreground">{item.rotulo}</p>
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate font-sans text-[0.9375rem] font-semibold tracking-normal">{item.titulo}</h3>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{item.contexto}</p>
                  </div>
                  <Button asChild variant="outline" size="sm" className="w-32 max-sm:col-start-2">
                    <Link href={item.href} aria-label={`${item.acao}: ${item.titulo}`}>
                      {item.acao}
                    </Link>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="space-y-6">
        <section aria-labelledby="titulo-visitas" className={CARD}>
          <header className="flex items-baseline justify-between border-b border-border px-5 py-4">
            <h2 id="titulo-visitas" className="text-lg leading-6">
              Próximas visitas
            </h2>
            <Link href="/atendimento/visitas" className="text-sm underline-offset-4 hover:underline">
              Ver agenda
            </Link>
          </header>
          <div className="space-y-5 px-5 py-4">
            {dias.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma visita hoje nem amanhã.</p>}
            {dias.map((d) => (
              <div key={d.titulo} className="space-y-3">
                <h3 className="label-mono text-muted-foreground">{d.titulo}</h3>
                <ul className="space-y-3">
                  {d.visitas.map((v) => (
                    <li key={v.id} className="flex gap-3.5 text-sm">
                      <span className="w-12 shrink-0 font-display text-lg leading-5 font-medium tabular-nums">
                        {formatarHora(v.dataHora, v.fusoHorario)}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium">{v.lead.nome ?? formatarTelefone(v.lead.telefone)}</p>
                        <p className="truncate text-xs text-muted-foreground">{v.produto}</p>
                        <div className="text-xs">
                          <Confirmacao estado={v.confirmacao} />
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
        <section aria-labelledby="titulo-dia" className={cn(CARD, 'px-5 py-4')}>
          <h2 id="titulo-dia" className="text-lg leading-6">
            Números de hoje
          </h2>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Conversas em que o lead escreveu</dt>
            <dd className="font-medium tabular-nums">{doDia.chatsHoje}</dd>
            <dt className="text-muted-foreground">Qualificados</dt>
            <dd className="font-medium tabular-nums">{doDia.qualificadosHoje}</dd>
            <dt className="text-muted-foreground">Passados ao especialista</dt>
            <dd className="font-medium tabular-nums">{doDia.passadosHoje}</dd>
            <dt className="text-muted-foreground">Visitas marcadas</dt>
            <dd className="font-medium tabular-nums">{doDia.agendadosHoje}</dd>
          </dl>
          <h3 id="titulo-agente" className="label-mono mt-4 text-muted-foreground">
            Com o agente
          </h3>
          <dl aria-labelledby="titulo-agente" className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Em conversa nas últimas 24 h</dt>
            <dd className="font-medium tabular-nums">{comAgente.conversas}</dd>
            <dt className="text-muted-foreground">Na triagem nas últimas 24 h</dt>
            <dd className="font-medium tabular-nums">{comAgente.triagem}</dd>
          </dl>
        </section>
      </div>
    </main>
  );
}
