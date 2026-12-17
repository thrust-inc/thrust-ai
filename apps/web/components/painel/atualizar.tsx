'use client';
// Refaz a página no servidor de tempos em tempos, com a aba visível, e na hora em que ela volta a
// ser vista. Para telas montadas no servidor, sem rota de API própria.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const INTERVALO_MS = 15_000;

export function Atualizar() {
  const router = useRouter();
  useEffect(() => {
    const ler = () => {
      if (!document.hidden) router.refresh();
    };
    const intervalo = setInterval(ler, INTERVALO_MS);
    document.addEventListener('visibilitychange', ler);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', ler);
    };
  }, [router]);
  return null;
}
