'use client';
// O login vai por HTTP para /api/auth, e não por Server Action: é nessa rota que valem o
// limite de tentativas por IP e a conferência da origem da requisição.
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function mensagemDeBloqueio(esperaSeg: number): string {
  if (!esperaSeg) return 'Muitas tentativas. Tente de novo mais tarde.';
  const minutos = Math.ceil(esperaSeg / 60);
  return `Muitas tentativas. Tente de novo em ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`;
}

export function Formulario({ destino }: { destino: string }) {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const r = await fetch('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: senha }),
    }).catch(() => null);
    if (r?.ok) {
      // Navegação completa, para o servidor montar o painel já com o cookie.
      window.location.assign(destino);
      return;
    }
    setEnviando(false);
    setSenha('');
    if (!r) setErro('Sem conexão com o servidor. Tente de novo.');
    else if (r.status === 429) setErro(mensagemDeBloqueio(Number(r.headers.get('x-retry-after'))));
    else if (r.status === 401 || r.status === 400) setErro('E-mail ou senha incorretos.');
    else setErro('Não foi possível entrar. Tente de novo.');
  }

  return (
    <form onSubmit={entrar} className="space-y-5 px-6 py-6">
      <div className="space-y-2">
        <Label htmlFor="email">E-mail</Label>
        <Input
          id="email"
          type="email"
          name="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="senha">Senha</Label>
        <Input
          id="senha"
          type="password"
          name="senha"
          autoComplete="current-password"
          required
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
        />
      </div>
      {erro && (
        <p role="alert" className="text-sm text-destructive">
          {erro}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={enviando}>
        {enviando ? 'Entrando...' : 'Entrar'}
      </Button>
    </form>
  );
}
