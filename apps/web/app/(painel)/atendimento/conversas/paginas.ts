// Estado e página da Triagem, como vão no endereço da API. O filtro roda no banco: a tela só tem as
// conversas da página.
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
