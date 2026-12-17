// O dia de uma data em relação a hoje, no fuso do produto.
const DIA_MS = 24 * 3600_000;
const FUSO_PADRAO = 'America/Sao_Paulo';

/** Dias de calendário entre hoje e a data: 0 é hoje, 1 é amanhã, -1 é ontem. */
export function diasAte(data: Date, agora: Date, fuso: string = FUSO_PADRAO): number {
  // en-CA escreve AAAA-MM-DD, que o Date lê como meia-noite em UTC.
  const dia = (d: Date) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(d));
  return Math.round((dia(data) - dia(agora)) / DIA_MS);
}

/** "hoje", "amanhã", "ontem" ou "sábado", com a data: "Sábado, 19 de dezembro". */
export function tituloDoDia(data: Date, agora: Date, fuso: string = FUSO_PADRAO): string {
  const parte = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, ...o }).format(data);
  const perto: Record<number, string> = { [-1]: 'Ontem', 0: 'Hoje', 1: 'Amanhã' };
  const semana = parte({ weekday: 'long' });
  const nome = perto[diasAte(data, agora, fuso)] ?? semana[0]!.toUpperCase() + semana.slice(1);
  return `${nome}, ${parte({ day: 'numeric', month: 'long' })}`;
}
