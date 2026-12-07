// Filtros da lista do CHAT. A lista chega inteira do servidor e é filtrada na tela; o filtro
// escolhido fica na URL (?filtro=), para valer também ao abrir uma conversa.
import type { ConversaDaLista } from './tipos.ts';

export const FILTROS = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'ia', rotulo: 'IA' },
  { id: 'humano', rotulo: 'Humano' },
  { id: 'aguardando', rotulo: 'Aguardando' },
] as const;

export type Filtro = (typeof FILTROS)[number]['id'];

type Filtravel = Pick<ConversaDaLista, 'status' | 'aguardandoResposta'>;

const PASSA: Record<Filtro, (c: Filtravel) => boolean> = {
  todos: () => true,
  ia: (c) => c.status === 'ativa',
  humano: (c) => c.status === 'com_humano',
  aguardando: (c) => c.aguardandoResposta,
};

/** O filtro da URL. Valor desconhecido ou ausente vira "todos". */
export function lerFiltro(valor: string | null | undefined): Filtro {
  return FILTROS.find((f) => f.id === valor)?.id ?? 'todos';
}

export function filtrarConversas<T extends Filtravel>(lista: T[], filtro: Filtro): T[] {
  return lista.filter(PASSA[filtro]);
}

export function contarPorFiltro(lista: Filtravel[]): Record<Filtro, number> {
  const contagem = { todos: 0, ia: 0, humano: 0, aguardando: 0 };
  for (const c of lista) for (const f of FILTROS) if (PASSA[f.id](c)) contagem[f.id]++;
  return contagem;
}

/** O caminho com o filtro na URL. "todos" é o padrão e não aparece. */
export function comFiltro(caminho: string, filtro: Filtro): string {
  return filtro === 'todos' ? caminho : `${caminho}?filtro=${filtro}`;
}
