'use client';
// Tela do simulador: a pessoa faz o papel do lead e conversa com o agente, sem a Meta.
// A conversa é lida a cada 2 s. "digitando..." aparece enquanto há um turno rodando.
import { useEffect, useState, type FormEvent } from 'react';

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
    <main style={{ maxWidth: 560, margin: '24px auto', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 20 }}>Simulador de conversa</h1>
      <fieldset style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
        <legend>Lead</legend>
        <label>
          Telefone <input value={telefone} onChange={(e) => setTelefone(e.target.value.replace(/\D/g, ''))} />
        </label>
        <label>
          Nome do perfil <input value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label>
          ID do anúncio (opcional, só na próxima mensagem){' '}
          <input value={sourceId} onChange={(e) => setSourceId(e.target.value)} />
        </label>
      </fieldset>

      <section
        aria-live="polite"
        style={{ border: '1px solid #ccc', borderRadius: 8, padding: 12, minHeight: 240, display: 'grid', gap: 8 }}
      >
        {conversa?.mensagens.map((m) => (
          <div
            key={m.id}
            style={{
              justifySelf: m.direcao === 'entrada' ? 'end' : 'start',
              background: m.direcao === 'entrada' ? '#dcf8c6' : '#f1f1f1',
              borderRadius: 8,
              padding: '6px 10px',
              maxWidth: '80%',
              whiteSpace: 'pre-wrap',
            }}
          >
            {m.texto}
            {m.direcao === 'saida' && (
              <div style={{ fontSize: 11, color: '#666' }}>
                {ROTULO_ORIGEM[m.origem] ?? m.origem} · {m.status}
              </div>
            )}
          </div>
        ))}
        {conversa?.digitando && <em style={{ color: '#666' }}>digitando...</em>}
        {!conversa && <p style={{ color: '#666' }}>Nenhuma mensagem deste telefone ainda.</p>}
      </section>
      {conversa && <p style={{ fontSize: 12, color: '#666' }}>Conversa: {conversa.status}</p>}

      <form onSubmit={enviar} style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Escreva como o lead"
          style={{ flex: 1 }}
          aria-label="Mensagem do lead"
        />
        <button type="submit">Enviar</button>
      </form>
      {erro && <p style={{ color: '#b00' }}>{erro}</p>}
    </main>
  );
}
