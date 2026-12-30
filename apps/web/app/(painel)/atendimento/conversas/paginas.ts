// Filtro e página da Triagem, como vão no endereço da API. O filtro roda no banco: a tela só tem as
// conversas da página.
import type { EstadoTriagem } from '@thrust/domain';

export const ROTULO_TRIAGEM: Record<EstadoTriagem, string> = {
  em_andamento: 'Em andamento',
  parada: 'Parada',
};

/** Quem escreveu nas últimas 24 horas, e quem parou e talvez valha resgatar. */
export const FILTROS_TRIAGEM = [
  { id: 'andamento', rotulo: 'Em andamento', estados: ['em_andamento'] },
  { id: 'parados', rotulo: 'Parados', estados: ['parada'] },
] as const satisfies readonly { id: string; rotulo: string; estados: readonly EstadoTriagem[] }[];

export type FiltroTriagem = (typeof FILTROS_TRIAGEM)[number]['id'];

/** A linha de situação da conversa na Triagem: quantos objetivos o lead respondeu, e se parou. */
export function situacaoNaTriagem(c: { triagem: EstadoTriagem; respostas: number }): string {
  const parou = c.triagem === 'parada';
  if (c.respostas === 0) return parou ? 'Sem resposta · parou' : 'Sem resposta ainda';
  return `${c.respostas} ${c.respostas === 1 ? 'resposta' : 'respostas'}${parou ? ' · parou' : ''}`;
}

/** O filtro da URL. Valor desconhecido ou ausente mostra a Triagem inteira. */
export function lerFiltro(valor: string | null | undefined): FiltroTriagem | undefined {
  return FILTROS_TRIAGEM.find((f) => f.id === valor)?.id;
}

/** Os estados que o filtro mostra. Sem filtro, nada: valem todos. */
export function estadosDo(filtro: FiltroTriagem | undefined): readonly EstadoTriagem[] | undefined {
  return FILTROS_TRIAGEM.find((f) => f.id === filtro)?.estados;
}

/** A página da URL. Valor ausente ou que não é um número de página vira a primeira. */
export function lerPagina(valor: string | null | undefined): number {
  const n = valor && /^\d+$/.test(valor) ? Number(valor) : 1;
  return Number.isSafeInteger(n) && n >= 1 ? n : 1;
}

/** O caminho com o filtro e a página na URL. A primeira página e a Triagem inteira não aparecem. */
export function naTriagem(
  caminho: string,
  { filtro, pagina = 1 }: { filtro?: FiltroTriagem; pagina?: number },
): string {
  const p = new URLSearchParams();
  if (filtro) p.set('filtro', filtro);
  if (pagina > 1) p.set('pagina', String(pagina));
  return p.size > 0 ? `${caminho}?${p}` : caminho;
}
