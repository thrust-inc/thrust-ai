'use client';
import { useState } from 'react';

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
    <button type="button" onClick={sair} disabled={saindo}>
      Sair
    </button>
  );
}
