// O grupo Triagem na URL: se está aberto (?triagem=1), o estado e a página. Vale também ao abrir uma
// conversa, e o filtro roda no banco: a tela só tem as conversas da página.
import type { EstadoTriagem } from '@thrust/domain';

export const ESTADOS = [
  { id: 'chegou', rotulo: 'Chegou agora' },
  { id: 'aguardando_resposta', rotulo: 'Aguardando resposta' },
  { id: 'aguardando_nome', rotulo: 'Aguardando nome' },
  { id: 'parou', rotulo: 'Parou' },
  { id: 'sem_conversa', rotulo: 'Sem conversa' },
] as const satisfies readonly { id: EstadoTriagem; rotulo: string }[];

/** O estado da URL. Valor desconhecido ou ausente mostra a Triagem inteira. */
export function lerEstado(valor: string | null | undefined): EstadoTriagem | undefined {
  return ESTADOS.find((e) => e.id === valor)?.id;
}

/** A página da URL. Valor ausente ou que não é um número de página vira a primeira. */
export function lerPagina(valor: string | null | undefined): number {
  const n = valor && /^\d+$/.test(valor) ? Number(valor) : 1;
  return Number.isSafeInteger(n) && n >= 1 ? n : 1;
}

/** O caminho com o estado e a página na URL. A primeira página e a Triagem inteira não aparecem. */
export function naTriagem(
  caminho: string,
  { estado, pagina = 1 }: { estado?: EstadoTriagem; pagina?: number },
): string {
  const p = new URLSearchParams();
  if (estado) p.set('estado', estado);
  if (pagina > 1) p.set('pagina', String(pagina));
  return p.size > 0 ? `${caminho}?${p}` : caminho;
}

export type TriagemNaUrl = { aberta: boolean; estado?: EstadoTriagem; pagina?: number };

export function lerTriagem(busca: { get(nome: string): string | null }) {
  return {
    aberta: busca.get('triagem') === '1',
    estado: lerEstado(busca.get('estado')),
    pagina: lerPagina(busca.get('pagina')),
  };
}

/** Os parâmetros da URL com a Triagem assim. Os outros continuam. Sem nenhum, vazio. */
export function comTriagem(busca: URLSearchParams, { aberta, estado, pagina = 1 }: TriagemNaUrl): string {
  const p = new URLSearchParams(busca);
  for (const nome of ['triagem', 'estado', 'pagina']) p.delete(nome);
  if (aberta) {
    p.set('triagem', '1');
    if (estado) p.set('estado', estado);
    if (pagina > 1) p.set('pagina', String(pagina));
  }
  return p.size > 0 ? `?${p}` : '';
}
