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
