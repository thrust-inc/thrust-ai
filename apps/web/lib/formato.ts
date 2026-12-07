// Formatação para as telas do painel. As datas saem no fuso do produto, que é como o lead
// combinou a visita, e não no fuso de quem está olhando.

const FUSO_PADRAO = 'America/Sao_Paulo';

/** "sáb., 05/12 · 10:00" */
export function formatarDataHora(data: Date | string, fuso: string = FUSO_PADRAO): string {
  const d = new Date(data);
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, weekday: 'short', day: '2-digit', month: '2-digit' });
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' });
  return `${dia.format(d)} · ${hora.format(d)}`;
}

/** "05/12/2026" */
export function formatarData(data: Date | string, fuso: string = FUSO_PADRAO): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    new Date(data),
  );
}

/** "10:42" */
export function formatarHora(data: Date | string, fuso: string = FUSO_PADRAO): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: fuso, hour: '2-digit', minute: '2-digit' }).format(
    new Date(data),
  );
}

/** Telefone brasileiro com DDI: "+55 11 99999-0000". Outros formatos saem só com o "+". */
export function formatarTelefone(telefone: string | null): string {
  if (!telefone) return 'sem telefone';
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(telefone);
  return m ? `+55 ${m[1]} ${m[2]}-${m[3]}` : `+${telefone}`;
}

/** Primeira letra do nome, para o avatar. Sem nome, um ponto de interrogação. */
export function inicial(nome: string | null): string {
  return nome?.trim()[0]?.toUpperCase() ?? '?';
}

/** Duração curta: "45s", "2m10s", "1h05m". Sem valor, um travessão. */
export function formatarDuracao(segundos: number | null): string {
  if (segundos === null) return '—';
  const s = Math.max(0, Math.round(segundos));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
}

/** Fração de 0 a 1 como percentual inteiro: "88%". Sem valor, um travessão. */
export function formatarPercentual(fracao: number | null): string {
  return fracao === null ? '—' : `${Math.round(fracao * 100)}%`;
}
