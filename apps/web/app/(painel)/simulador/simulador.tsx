'use client';
// Tela do simulador: a pessoa faz o papel do lead e conversa com o agente, sem a Meta.
// A conversa é lida a cada 2 s. "digitando..." aparece enquanto há um turno rodando.
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUp } from 'lucide-react';
import { Bolha, Digitando } from '@/components/painel/bolha';
import { CabecalhoPainel } from '@/components/painel/cabecalho-painel';
import { Ponto } from '@/components/painel/ponto';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Mensagem = {
  id: string;
  direcao: 'entrada' | 'saida';
  origem: string;
  texto: string | null;
  status: string | null;
};
type Conversa = { status: string; digitando: boolean; mensagens: Mensagem[] };

const ROTULO_ORIGEM: Record<string, string> = {
  agente: 'agente',
  sistema: 'aviso automático',
  fallback: 'fallback',
  humano: 'equipe',
  template: 'template',
};

const ROTULO_STATUS: Record<string, string> = {
  ativa: 'com o agente',
  com_humano: 'com a equipe',
  encerrada: 'encerrada',
};

export function Simulador() {
  const [telefone, setTelefone] = useState('5511900000001');
  const [nome, setNome] = useState('Lead de teste');
  const [sourceId, setSourceId] = useState('');
  const [texto, setTexto] = useState('');
  const [conversa, setConversa] = useState<Conversa | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    const ler = async () => {
      const r = await fetch(`/api/simulador?telefone=${encodeURIComponent(telefone)}`).catch(() => null);
      if (!ativo || !r) return;
      if (r.ok) setConversa(((await r.json()) as { conversa: Conversa | null }).conversa);
    };
    void ler();
    const intervalo = setInterval(ler, 2000);
    return () => {
      ativo = false;
      clearInterval(intervalo);
    };
  }, [telefone]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    setErro(null);
    const r = await fetch('/api/simulador', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ telefone, nome, texto, sourceId }),
    });
    if (!r.ok) {
      setErro(((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? `erro ${r.status}`);
      return;
    }
    setTexto('');
    setSourceId(''); // o referral vem só na primeira mensagem de cada clique no anúncio
  }

  return (
    <main className="grid gap-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,28rem)] lg:items-start lg:justify-center">
      <section className="space-y-5">
        <div className="space-y-2">
          <p className="label-mono text-muted-foreground">Simulador</p>
          <h1 className="text-3xl leading-[1.05]">Converse como o lead.</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            A mensagem entra pelo mesmo caminho do WhatsApp, sem passar pela Meta.
          </p>
        </div>
        <fieldset className="space-y-4">
          <legend className="sr-only">Lead</legend>
          <div className="space-y-2">
            <Label htmlFor="telefone">Telefone</Label>
            <Input
              id="telefone"
              inputMode="numeric"
              className="font-mono"
              value={telefone}
              onChange={(e) => setTelefone(e.target.value.replace(/\D/g, ''))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nome">Nome do perfil</Label>
            <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sourceId">ID do anúncio</Label>
            <Input id="sourceId" className="font-mono" value={sourceId} onChange={(e) => setSourceId(e.target.value)} />
            <p className="text-xs text-muted-foreground">Opcional. Vale só para a próxima mensagem.</p>
          </div>
        </fieldset>
      </section>

      <section className="overflow-hidden rounded-[2rem] border border-border-strong bg-card shadow-soft">
        <CabecalhoPainel
          avatar={(nome.trim()[0] ?? 'L').toUpperCase()}
          titulo={nome || 'Lead de teste'}
          estado={conversa ? `conversa ${ROTULO_STATUS[conversa.status] ?? conversa.status}` : 'sem conversa'}
        >
          {conversa?.digitando && (
            <span className="label-mono flex items-center gap-1.5">
              <Ponto />
              Ao vivo
            </span>
          )}
        </CabecalhoPainel>
        <div aria-live="polite" className="flex h-[26rem] flex-col-reverse overflow-y-auto bg-surface/60 p-4">
          <div className="flex flex-col gap-2">
            {!conversa && (
              <p className="self-center py-10 text-sm text-muted-foreground">Nenhuma mensagem deste telefone ainda.</p>
            )}
            {conversa?.mensagens.map((m) => (
              <Bolha
                key={m.id}
                lado={m.direcao === 'entrada' ? 'nosso' : 'deles'}
                rodape={m.direcao === 'saida' ? `${ROTULO_ORIGEM[m.origem] ?? m.origem} · ${m.status}` : undefined}
              >
                {m.texto}
              </Bolha>
            ))}
            {conversa?.digitando && <Digitando />}
          </div>
        </div>
        <form onSubmit={enviar} className="flex items-center gap-2 border-t border-border p-3">
          <Input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escreva como o lead"
            aria-label="Mensagem do lead"
            className="rounded-full"
          />
          <Button type="submit" size="icon" aria-label="Enviar" disabled={!texto.trim()}>
            <ArrowUp strokeWidth={1.5} />
          </Button>
        </form>
        {erro && (
          <p role="alert" className="border-t border-border px-5 py-3 text-sm text-destructive">
            {erro}
          </p>
        )}
      </section>
    </main>
  );
}
