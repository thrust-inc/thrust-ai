import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotuloDaHora, rotuloDoDia } from '../../app/(painel)/atendimento/visitas/horario.ts';

test('o dia sai curto, com o dia da semana e a data', () => {
  assert.equal(rotuloDoDia({ data: '2026-12-05', diaSemana: 'sábado' }), 'sáb., 5/12');
  assert.equal(rotuloDoDia({ data: '2026-12-07', diaSemana: 'segunda-feira' }), 'seg., 7/12');
});

test('a hora é a do fuso do produto, como veio no horário', () => {
  assert.equal(rotuloDaHora('2026-12-05T10:00:00-03:00'), '10h');
  assert.equal(rotuloDaHora('2026-12-05T09:30:00-04:00'), '9h30');
});
