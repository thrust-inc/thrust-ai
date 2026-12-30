'use client';
// O especialista marca, remarca ou cancela a visita. O seletor mostra os dias e as horas livres do
// produto da conversa; marcar não muda quem está com a conversa.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { HorariosParaVisita } from '@thrust/domain';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { rotuloDaHora, rotuloDoDia } from './horario.ts';

const MENSAGEM_DO_ERRO: Record<string, string> = {
  'sem permissão': 'Seu usuário não tem permissão para isso.',
  sem_produto: 'Esta conversa não tem um produto que receba visita.',
  ja_tem_visita: 'O lead já tem visita marcada neste produto.',
  horario_indisponivel: 'Esse horário acabou de ser ocupado. Escolha outro.',
};
const erroDe = async (r: Response | null) => {
  const codigo = r ? ((await r.json().catch(() => ({}))) as { erro?: string }).erro : undefined;
  return (codigo && MENSAGEM_DO_ERRO[codigo]) ?? 'Não deu certo. Atualize a página e tente de novo.';
};
const enviar = (url: string, corpo: unknown) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corpo),
  }).catch(() => null);

type Dias = HorariosParaVisita['dias'];

/**
 * Botão que abre o seletor de dia e hora. Sem `visitaId`, marca a visita do lead da conversa; com
 * ele, remarca essa visita.
 */
export function MarcarVisita({
  conversaId,
  nome,
  visitaId,
  aoMudar,
}: {
  conversaId: string;
  /** O nome do lead, para o rótulo do grupo de botões. */
  nome: string;
  visitaId?: string;
  aoMudar?: () => void;
}) {
  const router = useRouter();
  const [dias, setDias] = useState<Dias | null>(null);
  const [dia, setDia] = useState<string | null>(null);
  const [horario, setHorario] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const acao = visitaId ? 'Remarcar' : 'Marcar visita';

  async function abrir() {
    setOcupado(true);
    const r = await fetch(`/api/conversas/${conversaId}/visita`).catch(() => null);
    setOcupado(false);
    if (!r?.ok) return void toast.error(await erroDe(r));
    const lidos = ((await r.json()) as HorariosParaVisita).dias;
    setDias(lidos);
    setDia(lidos[0]?.data ?? null);
    setHorario(null);
  }

  async function confirmar() {
    if (!horario) return;
    setOcupado(true);
    const r = visitaId
      ? await enviar(`/api/visitas/${visitaId}/alterar`, { acao: 'remarcar', novoHorario: horario })
      : await enviar(`/api/conversas/${conversaId}/visita`, { horario });
    setOcupado(false);
    if (!r?.ok) return void toast.error(await erroDe(r));
    toast.success(
      visitaId ? 'Visita remarcada.' : 'Visita marcada. Confirme com o lead e devolva a conversa ao agente.',
    );
    setDias(null);
    aoMudar?.();
    router.refresh();
  }

  if (!dias) {
    return (
      <Button size="sm" variant={visitaId ? 'outline' : 'default'} disabled={ocupado} onClick={abrir}>
        {acao}
      </Button>
    );
  }
  if (dias.length === 0) {
    return <p className="text-sm text-muted-foreground">O produto não tem horário livre para visita.</p>;
  }
  const horas = dias.find((d) => d.data === dia)?.horarios ?? [];
  return (
    <div className="space-y-3">
      <Chips
        rotulo="Dia"
        grupo={`Dia da visita de ${nome}`}
        itens={dias.map((d) => ({ id: d.data, rotulo: rotuloDoDia(d) }))}
        valor={dia}
        escolher={(id) => {
          setDia(id);
          setHorario(null);
        }}
      />
      <Chips
        rotulo="Hora"
        grupo={`Hora da visita de ${nome}`}
        itens={horas.map((h) => ({ id: h, rotulo: rotuloDaHora(h) }))}
        valor={horario}
        escolher={setHorario}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!horario || ocupado} onClick={confirmar}>
          {visitaId ? 'Remarcar' : 'Marcar'}
        </Button>
        <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setDias(null)}>
          Voltar
        </Button>
      </div>
    </div>
  );
}

function Chips({
  rotulo,
  grupo,
  itens,
  valor,
  escolher,
}: {
  rotulo: string;
  grupo: string;
  itens: { id: string; rotulo: string }[];
  valor: string | null;
  escolher: (id: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <div role="group" aria-label={grupo} className="flex flex-wrap gap-1.5">
        {itens.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === valor}
            onClick={() => escolher(item.id)}
            className={cn(
              'min-h-9 rounded-lg border px-3 text-[13px] tabular-nums',
              item.id === valor
                ? 'border-foreground bg-foreground text-background'
                : 'border-border-strong bg-card hover:bg-surface',
            )}
          >
            {item.rotulo}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Cancela a visita, com um segundo clique para confirmar. */
export function CancelarVisita({ visitaId }: { visitaId: string }) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  async function cancelar() {
    setOcupado(true);
    const r = await enviar(`/api/visitas/${visitaId}/alterar`, { acao: 'cancelar' });
    setOcupado(false);
    if (!r?.ok) return void toast.error(await erroDe(r));
    toast.success('Visita cancelada.');
    router.refresh();
  }

  if (!confirmando) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setConfirmando(true)}>
        Cancelar visita
      </Button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="destructive" disabled={ocupado} onClick={cancelar}>
        Cancelar mesmo
      </Button>
      <Button size="sm" variant="ghost" disabled={ocupado} onClick={() => setConfirmando(false)}>
        Manter
      </Button>
    </span>
  );
}
