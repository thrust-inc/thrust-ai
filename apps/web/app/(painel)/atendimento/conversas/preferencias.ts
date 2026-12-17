'use client';
// Como a pessoa deixou a lista do CHAT: os grupos fechados e o estado escolhido na Triagem. Fica no
// navegador, para valer ao trocar de aba e ao recarregar.
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { EstadoTriagem } from '@thrust/domain';
import { lerEstado } from './paginas.ts';
import type { ConversaDaLista } from './tipos.ts';

export type Grupo = ConversaDaLista['status'] | 'triagem';
export type Preferencias = { fechados: Grupo[]; estado?: EstadoTriagem };

const GRUPOS: readonly unknown[] = ['com_humano', 'ativa', 'encerrada', 'triagem'] satisfies Grupo[];
const CHAVE = 'thrust:lista-do-chat';
const EVENTO = 'thrust:lista-do-chat';

/** O que estava guardado. Valor ausente ou estragado vira o começo: encerradas e triagem fechadas. */
export function lerPreferencias(guardado: string | null): Preferencias {
  let p: { fechados?: unknown; estado?: unknown } | null = null;
  try {
    p = guardado ? JSON.parse(guardado) : null;
  } catch {
    // Estragado: vale o começo.
  }
  if (!Array.isArray(p?.fechados)) return { fechados: ['encerrada', 'triagem'], estado: undefined };
  return {
    fechados: p.fechados.filter((g): g is Grupo => GRUPOS.includes(g)),
    estado: typeof p.estado === 'string' ? lerEstado(p.estado) : undefined,
  };
}

export function alternarGrupo(p: Preferencias, grupo: Grupo): Preferencias {
  const fechado = p.fechados.includes(grupo);
  return { ...p, fechados: fechado ? p.fechados.filter((g) => g !== grupo) : [...p.fechados, grupo] };
}

/** Vale quando o navegador não deixa guardar: dura enquanto a página não é recarregada. */
let naMemoria: string | null = null;

function ler(): string | null {
  try {
    return localStorage.getItem(CHAVE) ?? naMemoria;
  } catch {
    return naMemoria;
  }
}

function assinar(aoMudar: () => void) {
  window.addEventListener(EVENTO, aoMudar);
  return () => window.removeEventListener(EVENTO, aoMudar);
}

export function usePreferencias(): [Preferencias, (mudar: (p: Preferencias) => Preferencias) => void] {
  const guardado = useSyncExternalStore(assinar, ler, () => null);
  const preferencias = useMemo(() => lerPreferencias(guardado), [guardado]);
  const mudar = useCallback((f: (p: Preferencias) => Preferencias) => {
    naMemoria = JSON.stringify(f(lerPreferencias(ler())));
    try {
      localStorage.setItem(CHAVE, naMemoria);
    } catch {
      // Fica só na memória.
    }
    window.dispatchEvent(new Event(EVENTO));
  }, []);
  return [preferencias, mudar];
}
