// O prazo da retomada fica gravado em minutos e é escrito na tela em horas ou em dias.
export type Unidade = 'horas' | 'dias';
const MINUTOS = { horas: 60, dias: 24 * 60 } as const;

/** Em dias quando dá um número inteiro de dias; senão, em horas. */
export function prazoNaTela(minutos: number): { valor: number; unidade: Unidade } {
  if (minutos >= MINUTOS.dias && minutos % MINUTOS.dias === 0)
    return { valor: minutos / MINUTOS.dias, unidade: 'dias' };
  return { valor: minutos / MINUTOS.horas, unidade: 'horas' };
}

/** Nulo quando o que foi digitado não é um prazo: vazio, zero, negativo ou com fração de minuto. */
export function prazoEmMinutos(valor: string, unidade: Unidade): number | null {
  const n = Number(valor.replace(',', '.'));
  const minutos = n * MINUTOS[unidade];
  return valor.trim() && Number.isFinite(n) && n > 0 && Number.isInteger(minutos) ? minutos : null;
}

/** "20 horas", "3 dias", "1 dia". */
export function prazoPorExtenso(minutos: number): string {
  const { valor, unidade } = prazoNaTela(minutos);
  const numero = valor.toLocaleString('pt-BR');
  return `${numero} ${valor === 1 ? unidade.slice(0, -1) : unidade}`;
}
