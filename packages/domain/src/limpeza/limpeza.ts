// Limpeza de CPF e número de cartão, aplicada a todo texto de mensagem antes de gravar.
// Cartão: 13 a 19 dígitos (separados ou não por espaço ou hífen) que passam no Luhn.
// CPF formatado (000.000.000-00) sai sempre. Onze dígitos soltos ou com espaços
// só saem se o dígito verificador bater, para não apagar telefone.

const CARTAO = /(?<![\d.,])\d(?:[ -]?\d){12,18}(?![\d,]|\.\d)/g;
const CPF_FORMATADO = /(?<![\d.])\d{3}\.\d{3}\.\d{3}-\d{2}(?![\d])/g;
const CPF_SOLTO = /(?<![\d.,-])\d{3} ?\d{3} ?\d{3} ?\d{2}(?![\d,]|[.-]\d)/g;

export const MARCADOR_CPF = '[CPF removido]';
export const MARCADOR_CARTAO = '[cartão removido]';

export function limparDadosSensiveis(texto: string): string {
  return texto
    .replace(CARTAO, (m) => (luhnValido(soDigitos(m)) ? MARCADOR_CARTAO : m))
    .replace(CPF_FORMATADO, MARCADOR_CPF)
    .replace(CPF_SOLTO, (m) => (cpfValido(soDigitos(m)) ? MARCADOR_CPF : m));
}

function soDigitos(s: string): string {
  return s.replace(/\D/g, '');
}

function luhnValido(digitos: string): boolean {
  let soma = 0;
  for (let i = 0; i < digitos.length; i++) {
    let d = Number(digitos[digitos.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    soma += d;
  }
  return soma % 10 === 0;
}

function cpfValido(digitos: string): boolean {
  if (digitos.length !== 11 || /^(\d)\1{10}$/.test(digitos)) return false;
  const d = [...digitos].map(Number);
  for (const n of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += d[i]! * (n + 1 - i);
    if (((soma * 10) % 11) % 10 !== d[n]) return false;
  }
  return true;
}
