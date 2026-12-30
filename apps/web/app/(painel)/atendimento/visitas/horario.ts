// Rótulos do seletor de dia e hora da visita. Os horários chegam em ISO 8601 com o deslocamento
// do fuso do produto, e o rótulo sai do próprio texto: a hora é a do produto, não a do navegador.

/** "sáb., 5/12", da data em AAAA-MM-DD e do dia da semana por extenso. */
export function rotuloDoDia(dia: { data: string; diaSemana: string }): string {
  const [, mes, numero] = dia.data.split('-');
  return `${dia.diaSemana.replace('-feira', '').slice(0, 3)}., ${Number(numero)}/${Number(mes)}`;
}

/** "10h" ou "10h30", do horário em ISO 8601. */
export function rotuloDaHora(iso: string): string {
  const [hora, minuto] = iso.slice(11, 16).split(':');
  return minuto === '00' ? `${Number(hora)}h` : `${Number(hora)}h${minuto}`;
}
