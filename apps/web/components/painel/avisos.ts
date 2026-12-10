'use client';
// Contador de avisos não vistos, lido pela barra lateral e pelas abas a cada poucos segundos.
import { useEffect, useState } from 'react';

export type Avisos = { total: number; handoffs: number; visitas: number; indicacoes: number };

/** De quanto em quanto tempo o contador de avisos é lido (A18: polling de 3 a 5 s). */
const INTERVALO_AVISOS_MS = 5000;
/** A tela que marcou um aviso como visto dispara este evento, e o contador é lido na hora. */
export const EVENTO_AVISOS = 'thrust:avisos';

export function useAvisos(): Avisos | null {
  const [avisos, setAvisos] = useState<Avisos | null>(null);
  useEffect(() => {
    let ativo = true;
    const ler = async () => {
      if (document.hidden) return;
      const r = await fetch('/api/avisos').catch(() => null);
      if (ativo && r?.ok) setAvisos((await r.json()) as Avisos);
    };
    void ler();
    const intervalo = setInterval(ler, INTERVALO_AVISOS_MS);
    window.addEventListener(EVENTO_AVISOS, ler);
    document.addEventListener('visibilitychange', ler);
    return () => {
      ativo = false;
      clearInterval(intervalo);
      window.removeEventListener(EVENTO_AVISOS, ler);
      document.removeEventListener('visibilitychange', ler);
    };
  }, []);
  return avisos;
}
