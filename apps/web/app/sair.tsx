'use client';
import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Sair do painel. Na barra lateral é só o ícone; na tela de sem acesso, o botão com texto. */
export function BotaoSair({ comTexto = false }: { comTexto?: boolean }) {
  const [saindo, setSaindo] = useState(false);

  async function sair() {
    setSaindo(true);
    await fetch('/api/auth/sign-out', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    }).catch(() => null);
    window.location.assign('/login');
  }

  if (comTexto) {
    return (
      <Button type="button" variant="outline" size="sm" onClick={sair} disabled={saindo}>
        Sair
      </Button>
    );
  }
  return (
    <Button type="button" variant="ghost" size="icon-sm" onClick={sair} disabled={saindo} aria-label="Sair">
      <LogOut strokeWidth={1.5} />
    </Button>
  );
}
