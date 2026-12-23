'use client';
// As retomadas do modelo, a única parte da aba Modelos que se edita na fase 1. A tela avisa das
// regras enquanto a pessoa monta a lista, e quem decide se a lista vale é o DOMAIN, ao salvar.
import { useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { Retomada } from '@thrust/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { prazoEmMinutos, prazoNaTela, type Unidade } from './prazo.ts';

type Linha = { id: number; valor: string; unidade: Unidade; template: string; orientacao: string };

const MENSAGEM: Record<string, string> = {
  prazo_invalido: 'Informe um prazo maior que zero.',
  prazo_fora_de_ordem: 'O prazo precisa ser maior que o da retomada anterior.',
  template_obrigatorio: 'Obrigatório: prazo acima de 24 horas só sai por template aprovado.',
  template_desconhecido: 'Esse template não está aprovado na conta.',
  formato: 'Confira os campos desta retomada.',
};
const LIMITE_SEM_TEMPLATE_MIN = 24 * 60;
const CAMPO =
  'h-10 w-full rounded-lg border border-border-strong bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

const paraLinha = (r: Retomada, id: number): Linha => {
  const { valor, unidade } = prazoNaTela(r.prazoMinutos);
  return {
    id,
    valor: valor.toLocaleString('pt-BR'),
    unidade,
    template: r.template ?? '',
    orientacao: r.orientacao ?? '',
  };
};

/** O que a tela já sabe dizer antes de salvar, pela posição na lista. */
function conferir(linhas: Linha[]): Record<number, string> {
  const problemas: Record<number, string> = {};
  let anterior = 0;
  linhas.forEach((l, i) => {
    const minutos = prazoEmMinutos(l.valor, l.unidade);
    if (minutos === null) problemas[i] = 'prazo_invalido';
    else if (minutos <= anterior) problemas[i] = 'prazo_fora_de_ordem';
    else if (minutos > LIMITE_SEM_TEMPLATE_MIN && !l.template) problemas[i] = 'template_obrigatorio';
    if (minutos !== null) anterior = Math.max(anterior, minutos);
  });
  return problemas;
}

export function Retomadas({
  modelo,
  iniciais,
  templates,
}: {
  modelo: string;
  iniciais: Retomada[];
  templates: string[];
}) {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>(() => iniciais.map(paraLinha));
  const [proximoId, setProximoId] = useState(iniciais.length);
  const [doServidor, setDoServidor] = useState<Record<number, string>>({});
  const [ocupado, setOcupado] = useState(false);
  const problemas = { ...doServidor, ...conferir(linhas) };

  const mudar = (id: number, campos: Partial<Linha>) => {
    setDoServidor({});
    setLinhas((atuais) => atuais.map((l) => (l.id === id ? { ...l, ...campos } : l)));
  };
  const adicionar = () => {
    setLinhas((atuais) => [...atuais, { id: proximoId, valor: '', unidade: 'dias', template: '', orientacao: '' }]);
    setProximoId(proximoId + 1);
  };
  const remover = (id: number) => {
    setDoServidor({});
    setLinhas((atuais) => atuais.filter((l) => l.id !== id));
  };

  async function salvar() {
    setOcupado(true);
    const retomadas = linhas.map((l) => ({
      prazoMinutos: prazoEmMinutos(l.valor, l.unidade),
      template: l.template || null,
      orientacao: l.orientacao.trim() || null,
    }));
    const r = await fetch(`/api/modelos/${modelo}/retomadas`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ retomadas }),
    }).catch(() => null);
    setOcupado(false);
    if (r?.ok) {
      toast.success('Retomadas salvas. Valem a partir de agora.');
      router.refresh();
      return;
    }
    const corpo = r
      ? ((await r.json().catch(() => ({}))) as { problemas?: { ordem: number; problema: string }[] })
      : {};
    setDoServidor(Object.fromEntries((corpo.problemas ?? []).map((p) => [p.ordem - 1, p.problema])));
    toast.error(
      r?.status === 403
        ? 'Seu usuário não tem permissão para isso.'
        : r?.status === 400
          ? 'A lista não foi salva. Confira os avisos em cada retomada.'
          : 'Não deu certo. Atualize a página e tente de novo.',
    );
  }

  return (
    <div className="space-y-4">
      {linhas.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Sem retomadas: a agente não volta a falar com quem parou de responder.
        </p>
      )}
      <ol className="divide-y divide-border">
        {linhas.map((l, i) => {
          const minutos = prazoEmMinutos(l.valor, l.unidade);
          const problema = problemas[i];
          const noTemplate = problema === 'template_obrigatorio' || problema === 'template_desconhecido';
          return (
            <li
              key={l.id}
              aria-label={`Retomada ${i + 1}`}
              className="grid gap-3 py-4 md:grid-cols-[2rem_11rem_minmax(0,1fr)_minmax(0,1.4fr)_auto]"
            >
              <span className="label-mono pt-8 text-muted-foreground">{i + 1}</span>
              <div className="space-y-1.5">
                <label htmlFor={`prazo-${l.id}`} className="label-mono text-muted-foreground">
                  Prazo
                </label>
                <div className="flex gap-1.5">
                  <Input
                    id={`prazo-${l.id}`}
                    inputMode="decimal"
                    value={l.valor}
                    onChange={(e) => mudar(l.id, { valor: e.target.value })}
                    className="h-10 w-16 text-center tabular-nums"
                  />
                  <select
                    aria-label={`Unidade do prazo da retomada ${i + 1}`}
                    value={l.unidade}
                    onChange={(e) => mudar(l.id, { unidade: e.target.value as Unidade })}
                    className={CAMPO}
                  >
                    <option value="horas">horas</option>
                    <option value="dias">dias</option>
                  </select>
                </div>
                {problema && !noTemplate && <Aviso>{MENSAGEM[problema]}</Aviso>}
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`template-${l.id}`} className="label-mono text-muted-foreground">
                  Template
                </label>
                <select
                  id={`template-${l.id}`}
                  value={l.template}
                  onChange={(e) => mudar(l.id, { template: e.target.value })}
                  className={cn(CAMPO, noTemplate && 'border-warning bg-warning-surface/50')}
                >
                  <option value="">Sem template</option>
                  {/* O template ligado que saiu da lista dos aprovados continua visível, para a pessoa trocar. */}
                  {[...new Set([...templates, ...(l.template ? [l.template] : [])])].map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                {noTemplate ? (
                  <Aviso>{MENSAGEM[problema!]}</Aviso>
                ) : (
                  minutos !== null &&
                  minutos <= LIMITE_SEM_TEMPLATE_MIN && (
                    <p className="text-xs text-muted-foreground">
                      Opcional até 24 horas. Usado se o envio cair fora da janela.
                    </p>
                  )
                )}
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`orientacao-${l.id}`} className="label-mono text-muted-foreground">
                  Orientação para a agente
                </label>
                <Input
                  id={`orientacao-${l.id}`}
                  value={l.orientacao}
                  placeholder="Opcional"
                  onChange={(e) => mudar(l.id, { orientacao: e.target.value })}
                  className="h-10"
                />
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="md:mt-7"
                aria-label={`Remover a retomada ${i + 1}`}
                onClick={() => remover(l.id)}
              >
                Remover
              </Button>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" onClick={adicionar}>
          Adicionar retomada
        </Button>
        <Button disabled={ocupado || Object.keys(conferir(linhas)).length > 0} onClick={salvar}>
          Salvar retomadas
        </Button>
      </div>
    </div>
  );
}

function Aviso({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-warning-surface px-2.5 py-1.5 text-xs text-foreground">
      {children}
    </p>
  );
}
