'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function BotaoSair() {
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

  return (
    <Button type="button" variant="outline" size="sm" onClick={sair} disabled={saindo}>
      Sair
    </Button>
  );
}
