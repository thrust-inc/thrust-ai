import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limparDadosSensiveis } from '../../../src/limpeza/index.ts';

const casos: Array<[string, string, string]> = [
  ['CPF com pontuação', 'meu cpf é 529.982.247-25, ok?', 'meu cpf é [CPF removido], ok?'],
  ['CPF sem pontuação', 'cpf 52998224725', 'cpf [CPF removido]'],
  ['CPF com espaços', 'cpf 529 982 247 25 obrigado', 'cpf [CPF removido] obrigado'],
  ['cartão com espaços', 'cartão 4111 1111 1111 1111 vence 12/30', 'cartão [cartão removido] vence 12/30'],
  ['cartão com hífens', '5555-5555-5555-4444', '[cartão removido]'],
  ['cartão sem pontuação', 'numero 4111111111111111', 'numero [cartão removido]'],
  ['CPF formatado mesmo com dígito errado', 'cpf 123.456.789-00', 'cpf [CPF removido]'],
  ['dois dados no mesmo texto', '529.982.247-25 e 4111111111111111', '[CPF removido] e [cartão removido]'],
];

for (const [nome, entrada, esperado] of casos) {
  test(`remove ${nome}`, () => assert.equal(limparDadosSensiveis(entrada), esperado));
}

const mantidos: Array<[string, string]> = [
  ['texto comum', 'Quero visitar o apartamento no sábado às 10h'],
  ['telefone com DDD', 'me liga no (11) 98765-4321'],
  ['telefone sem pontuação que não é CPF válido', 'meu número é 11987654321'],
  ['valor em reais', 'minha renda é R$ 12.345,67 e a parcela 2.500'],
  ['sequência de cartão inválida (Luhn)', 'protocolo 4111 1111 1111 1112'],
  ['data e CEP', 'dia 01/12/2026, CEP 01310-100'],
];

for (const [nome, texto] of mantidos) {
  test(`mantém ${nome}`, () => assert.equal(limparDadosSensiveis(texto), texto));
}
