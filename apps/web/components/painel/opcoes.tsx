'use client';
import { useState } from 'react';
import type { OpcoesEnviadas } from '@thrust/domain';
import { cn } from '@/lib/utils';

/** Rótulo do botão que abre a lista no WhatsApp. */
const ABRIR_LISTA = 'Ver opções';

/**
 * Os botões ou a lista que saíram com a mensagem, abaixo da bolha. Sem `aoTocar`, é só leitura: o
 * chat do painel, e no simulador as opções de mensagens que a conversa já deixou para trás, que
 * ficam apagadas. Com `aoTocar`, a pessoa faz o papel do lead: toca no botão, ou abre a lista e
 * toca num item.
 */
export function Opcoes({
  opcoes,
  lado,
  apagadas = false,
  aoTocar,
}: {
  opcoes: OpcoesEnviadas;
  lado: 'nosso' | 'deles';
  apagadas?: boolean;
  aoTocar?: (item: OpcoesEnviadas['itens'][number]) => void;
}) {
  const [aberta, setAberta] = useState(false);
  const lista = opcoes.formato === 'lista';
  const nome = lista ? 'Opções da lista' : 'Botões da mensagem';

  if (aoTocar && lista) {
    if (!aberta) {
      return (
        <button
          type="button"
          onClick={() => setAberta(true)}
          className="min-h-11 rounded-xl border border-foreground bg-card px-4 text-[13px] font-medium hover:bg-surface"
        >
          {ABRIR_LISTA}
        </button>
      );
    }
    return (
      <ul aria-label={nome} className="w-64 max-w-full overflow-hidden rounded-xl border border-foreground bg-card">
        {opcoes.itens.map((item) => (
          <li key={item.id} className="border-b border-border last:border-b-0">
            <button
              type="button"
              onClick={() => aoTocar(item)}
              className="min-h-11 w-full px-3 text-left text-[13px] hover:bg-surface"
            >
              {item.rotulo}
            </button>
          </li>
        ))}
      </ul>
    );
  }

  if (aoTocar) {
    return (
      <div role="group" aria-label={nome} className="flex flex-wrap gap-1.5">
        {opcoes.itens.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => aoTocar(item)}
            className="min-h-11 rounded-xl border border-foreground bg-card px-4 text-[13px] font-medium hover:bg-surface"
          >
            {item.rotulo}
          </button>
        ))}
      </div>
    );
  }

  if (lista) {
    return (
      <div
        className={cn(
          'w-60 max-w-full overflow-hidden rounded-xl border border-border-strong bg-card text-xs',
          apagadas && 'border-border text-muted-foreground',
        )}
      >
        <p className="border-b border-border px-2.5 py-1.5 text-[11px] text-muted-foreground">Lista · {ABRIR_LISTA}</p>
        <ul aria-label={nome}>
          {opcoes.itens.map((item) => (
            <li key={item.id} className="border-b border-border/60 px-2.5 py-1.5 last:border-b-0">
              {item.rotulo}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <ul aria-label={nome} className={cn('flex flex-wrap gap-1.5', lado === 'nosso' && 'justify-end')}>
      {opcoes.itens.map((item) => (
        <li
          key={item.id}
          className={cn(
            'rounded-full border border-border-strong bg-card px-2.5 py-1 text-xs',
            apagadas && 'border-border bg-transparent text-muted-foreground',
          )}
        >
          {item.rotulo}
        </li>
      ))}
    </ul>
  );
}
