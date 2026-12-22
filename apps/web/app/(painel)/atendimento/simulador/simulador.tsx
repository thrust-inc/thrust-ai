'use client';
// Tela do simulador: a pessoa faz o papel do lead e conversa com o agente, sem a Meta.
// A conversa é lida a cada 2 s. "digitando..." aparece enquanto há um turno rodando.
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUp } from 'lucide-react';
import { Bolha, Digitando } from '@/components/painel/bolha';
import { Opcoes } from '@/components/painel/opcoes';
import { CabecalhoPainel } from '@/components/painel/cabecalho-painel';
import { Ponto } from '@/components/painel/ponto';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { comoRespondeu, opcoesAtivas, type MensagemComOpcoes } from '@/lib/opcoes';

type Mensagem = MensagemComOpcoes & {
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
  // A mensagem cujas opções a pessoa acabou de tocar: elas apagam na hora, sem esperar a leitura.
  const [tocada, setTocada] = useState<string | null>(null);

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

  /** Manda a mensagem do lead: o que ele escreveu, ou o rótulo da opção em que tocou, com o id dela. */
  async function mandar(mensagem: string, opcaoId?: string): Promise<boolean> {
    setErro(null);
    const r = await fetch('/api/simulador', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ telefone, nome, texto: mensagem, sourceId, opcaoId }),
    });
    if (!r.ok) {
      setErro(((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? `erro ${r.status}`);
      return false;
    }
    setSourceId(''); // o referral vem só na primeira mensagem de cada clique no anúncio
    return true;
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!texto.trim()) return;
    if (await mandar(texto)) setTexto('');
  }

  async function tocar(mensagemId: string, item: { id: string; rotulo: string }) {
    setTocada(mensagemId);
    if (!(await mandar(item.rotulo, item.id))) setTocada(null);
  }

  const mensagens = conversa?.mensagens ?? [];
  const ativa = opcoesAtivas(mensagens);

  return (
    <main className="grid gap-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,28rem)] lg:items-start lg:justify-center">
      <section className="space-y-5">
        <div className="space-y-2">
          <h2 className="font-display text-2xl leading-tight tracking-tight">Converse como o lead.</h2>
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
          estado={conversa ? `Conversa ${ROTULO_STATUS[conversa.status] ?? conversa.status}` : 'Sem conversa'}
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
            {mensagens.map((m, i) => {
              const lado = m.direcao === 'entrada' ? 'nosso' : 'deles';
              const daVez = m.id === ativa && m.id !== tocada;
              return (
                <Bolha
                  key={m.id}
                  lado={lado}
                  rodape={
                    m.direcao === 'saida'
                      ? [ROTULO_ORIGEM[m.origem] ?? m.origem, m.status, daVez && 'toque para responder']
                          .filter(Boolean)
                          .join(' · ')
                      : (comoRespondeu(mensagens, i) ?? undefined)
                  }
                  opcoes={
                    m.opcoes && (
                      <Opcoes
                        opcoes={m.opcoes}
                        lado={lado}
                        apagadas={!daVez}
                        aoTocar={daVez ? (item) => void tocar(m.id, item) : undefined}
                      />
                    )
                  }
                >
                  {m.texto}
                </Bolha>
              );
            })}
            {conversa?.digitando && <Digitando />}
          </div>
        </div>
        <form onSubmit={enviar} className="flex items-center gap-2 border-t border-border p-3">
          <Input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={ativa ? 'Ou escreva como o lead' : 'Escreva como o lead'}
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
