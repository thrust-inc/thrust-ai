'use client';
// A agenda mostra tudo da visita na própria linha: quem abre a aba já viu as novas, e o aviso delas
// sai do contador. A etiqueta "Nova" fica até a página ser aberta de novo.
import { useEffect } from 'react';
import { EVENTO_AVISOS } from '@/components/painel/avisos';

export function MarcarVistas({ ids }: { ids: string[] }) {
  const chave = ids.join(',');
  useEffect(() => {
    if (!chave) return;
    void Promise.all(
      chave.split(',').map((id) => fetch(`/api/visitas/${id}/vista`, { method: 'POST' }).catch(() => null)),
    ).then(() => window.dispatchEvent(new Event(EVENTO_AVISOS)));
  }, [chave]);
  return null;
}
