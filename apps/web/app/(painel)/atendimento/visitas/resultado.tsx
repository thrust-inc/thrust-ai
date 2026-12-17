'use client';
// Como foi a visita: a equipe escolhe o que aconteceu e, se ela aconteceu, a impressão do lead.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

const RESULTADOS = [
  { id: 'realizada', rotulo: 'Aconteceu' },
  { id: 'nao_compareceu', rotulo: 'Não veio' },
  { id: 'cancelada', rotulo: 'Foi cancelada' },
] as const;
const IMPRESSOES = [
  { id: 'positiva', rotulo: 'Positiva' },
  { id: 'duvida', rotulo: 'Com dúvida' },
  { id: 'negativa', rotulo: 'Negativa' },
] as const;

export function ResultadoDaVisita({ visitaId, nome }: { visitaId: string; nome: string }) {
  const router = useRouter();
  const [resultado, setResultado] = useState<string | null>(null);
  const [impressao, setImpressao] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const aconteceu = resultado === 'realizada';

  async function registrar() {
    setOcupado(true);
    const r = await fetch(`/api/visitas/${visitaId}/resultado`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ resultado, impressao: aconteceu ? (impressao ?? undefined) : undefined }),
    }).catch(() => null);
    setOcupado(false);
    if (r?.ok) toast.success('Resultado registrado.');
    else
      toast.error(
        r?.status === 403
          ? 'Seu usuário não tem permissão para isso.'
          : 'Não deu certo. Atualize a página e tente de novo.',
      );
    if (r?.ok) router.refresh();
  }

  return (
    <div className="space-y-3">
      <Opcoes
        rotulo="A visita"
        grupo={`Resultado da visita de ${nome}`}
        opcoes={RESULTADOS}
        valor={resultado}
        escolher={setResultado}
      />
      {aconteceu && (
        <Opcoes
          rotulo="A impressão foi"
          grupo={`Impressão de ${nome}`}
          opcoes={IMPRESSOES}
          valor={impressao}
          escolher={(v) => setImpressao(v === impressao ? null : v)}
        />
      )}
      {resultado && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={ocupado} onClick={registrar}>
            Registrar
          </Button>
          {aconteceu && !impressao && <span className="text-xs text-muted-foreground">A impressão é opcional.</span>}
        </div>
      )}
    </div>
  );
}

function Opcoes({
  rotulo,
  grupo,
  opcoes,
  valor,
  escolher,
}: {
  rotulo: string;
  grupo: string;
  opcoes: readonly { id: string; rotulo: string }[];
  valor: string | null;
  escolher: (id: string) => void;
}) {
  return (
    <div role="group" aria-label={grupo} className="flex flex-wrap items-center gap-2">
      <span className="w-28 text-sm text-muted-foreground">{rotulo}</span>
      {opcoes.map((o) => (
        <Button
          key={o.id}
          type="button"
          size="sm"
          variant={o.id === valor ? 'default' : 'outline'}
          aria-pressed={o.id === valor}
          onClick={() => escolher(o.id)}
        >
          {o.rotulo}
        </Button>
      ))}
    </div>
  );
}
