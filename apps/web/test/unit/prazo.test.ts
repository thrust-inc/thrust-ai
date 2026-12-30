import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prazoEmMinutos, prazoNaTela, prazoPorExtenso } from '../../app/(painel)/atendimento/modelos/prazo.ts';

test('o prazo aparece em dias quando fecha em dias, e em horas no resto', () => {
  assert.deepEqual(prazoNaTela(1200), { valor: 20, unidade: 'horas' });
  assert.deepEqual(prazoNaTela(4320), { valor: 3, unidade: 'dias' });
  assert.deepEqual(prazoNaTela(1500), { valor: 25, unidade: 'horas' });
  assert.deepEqual(prazoNaTela(90), { valor: 1.5, unidade: 'horas' });
});

test('o que a pessoa digita vira minutos, e o que não é prazo vira nulo', () => {
  assert.equal(prazoEmMinutos('20', 'horas'), 1200);
  assert.equal(prazoEmMinutos('7', 'dias'), 10080);
  assert.equal(prazoEmMinutos('1,5', 'horas'), 90);
  for (const torto of ['', ' ', '0', '-2', 'dois', '0,001']) assert.equal(prazoEmMinutos(torto, 'horas'), null, torto);
});

test('o prazo por extenso concorda com o número', () => {
  assert.equal(prazoPorExtenso(1200), '20 horas');
  assert.equal(prazoPorExtenso(60), '1 hora');
  assert.equal(prazoPorExtenso(1440), '1 dia');
  assert.equal(prazoPorExtenso(4320), '3 dias');
});
