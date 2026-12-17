import Link from 'next/link';
import { listarVisitas, precisaDeResultado, relogioDoSistema, type VisitaNaLista } from '@thrust/domain';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatarDataHora, formatarHora, formatarTelefone } from '@/lib/formato';
import { db } from '../../../../lib/db.ts';
import { exigirSessao } from '../../../../lib/sessao.ts';
import { agruparPorDia } from './agenda.ts';
import { Confirmacao } from './confirmacao.tsx';
import { MarcarVistas } from './marcar-vistas.tsx';
import { ResultadoDaVisita } from './resultado.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Visitas — Thrust' };

const ROTULO_STATUS: Record<VisitaNaLista['status'], string> = {
  agendada: 'Sem resultado',
  realizada: 'Aconteceu',
  nao_compareceu: 'Não veio',
  cancelada: 'Cancelada',
  sem_resultado: 'Sem resultado',
};
/** Quantas visitas já encerradas aparecem no fim da página. */
const ANTERIORES = 20;
const CARD = 'overflow-hidden rounded-2xl border border-border bg-card shadow-soft';
const nomeDo = (v: VisitaNaLista) => v.lead.nome ?? formatarTelefone(v.lead.telefone);

export default async function PaginaVisitas() {
  const sessao = await exigirSessao();
  const agora = relogioDoSistema.agora();
  const visitas = (await listarVisitas(db(), sessao.ctx)).sort((a, b) => a.dataHora.getTime() - b.dataHora.getTime());
  const semResultado = visitas.filter((v) => precisaDeResultado(v, agora));
  const proximas = visitas.filter((v) => v.status === 'agendada' && v.dataHora > agora);
  const anteriores = visitas
    .filter((v) => !semResultado.includes(v) && !proximas.includes(v))
    .reverse()
    .slice(0, ANTERIORES);
  const podeRegistrar = sessao.ctx.permissoes.includes('conversas.responder');

  return (
    <main className="space-y-6">
      {sessao.ctx.permissoes.includes('alertas.ver') && (
        <MarcarVistas ids={visitas.filter((v) => v.nova).map((v) => v.id)} />
      )}
      {semResultado.length > 0 && (
        <section aria-labelledby="titulo-resultado" className={CARD}>
          <h2 id="titulo-resultado" className="border-b border-border px-4 py-4 text-lg leading-6 sm:px-6">
            Falta dizer como foi
          </h2>
          <ul className="divide-y divide-border">
            {semResultado.map((v) => (
              <li key={v.id} className="grid gap-x-8 gap-y-3 bg-warning-surface/50 px-4 py-4 sm:px-6 lg:grid-cols-2">
                <div>
                  <p className="text-[0.9375rem] font-semibold">
                    <NomeDoLead visita={v} />
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {formatarDataHora(v.dataHora, v.fusoHorario)} · {v.produto}
                  </p>
                </div>
                {podeRegistrar && <ResultadoDaVisita visitaId={v.id} nome={nomeDo(v)} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {proximas.length === 0 && (
        <p className={`${CARD} px-6 py-14 text-center text-sm text-muted-foreground`}>Nenhuma visita marcada.</p>
      )}
      {agruparPorDia(proximas, agora).map((dia) => (
        <section key={dia.titulo} aria-label={dia.titulo} className={CARD}>
          <h2 className="border-b border-border px-4 py-4 text-lg leading-6 sm:px-6">{dia.titulo}</h2>
          <Table className="min-w-[44rem]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[10%] pl-4 sm:pl-6">Hora</TableHead>
                <TableHead className="w-[26%]">Lead</TableHead>
                <TableHead className="w-[22%]">Confirmação</TableHead>
                <TableHead>Para saber antes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dia.visitas.map((v) => (
                <TableRow key={v.id} className="align-top">
                  <TableCell className="pl-4 font-display text-lg leading-6 font-medium tabular-nums sm:pl-6">
                    {formatarHora(v.dataHora, v.fusoHorario)}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <span className="flex items-center gap-2 font-semibold">
                      <NomeDoLead visita={v} />
                      {v.nova && <Badge variant="warning">Nova</Badge>}
                    </span>
                    <p className="text-xs text-muted-foreground">{v.produto}</p>
                    <p className="font-mono text-xs text-muted-foreground">{formatarTelefone(v.lead.telefone)}</p>
                    {v.outrasNoMesmoHorario > 0 && <p className="text-xs">2ª visita neste horário</p>}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <Confirmacao estado={v.confirmacao} />
                  </TableCell>
                  <TableCell className="space-y-1 pr-4 whitespace-normal sm:pr-6">
                    <p>{v.resumo ?? <span className="text-muted-foreground">O agente não anotou nada ainda.</span>}</p>
                    {v.pontosVerificar.length > 0 && (
                      <p className="text-muted-foreground">Verificar: {v.pontosVerificar.join('; ')}</p>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ))}

      {anteriores.length > 0 && (
        <section aria-labelledby="titulo-anteriores" className={CARD}>
          <h2 id="titulo-anteriores" className="border-b border-border px-4 py-4 text-lg leading-6 sm:px-6">
            Anteriores
          </h2>
          <ul className="divide-y divide-border">
            {anteriores.map((v) => (
              <li key={v.id} className="flex items-baseline justify-between gap-4 px-4 py-3 text-sm sm:px-6">
                <span className="min-w-0 truncate">
                  <NomeDoLead visita={v} /> <span className="text-muted-foreground">· {v.produto}</span>
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {formatarDataHora(v.dataHora, v.fusoHorario)} · {ROTULO_STATUS[v.status]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function NomeDoLead({ visita: v }: { visita: VisitaNaLista }) {
  return (
    <Link href={`/atendimento/conversas/${v.conversaId}`} className="underline-offset-4 hover:underline">
      {nomeDo(v)}
    </Link>
  );
}
