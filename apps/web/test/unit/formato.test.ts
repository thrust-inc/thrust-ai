import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatarData,
  formatarDataHora,
  formatarDuracao,
  formatarHora,
  formatarPercentual,
  formatarTelefone,
  inicial,
} from '../../lib/formato.ts';

const SABADO_10H_SP = new Date('2026-12-05T13:00:00Z');

test('a data e a hora saem no fuso do produto, e não no do servidor', () => {
  assert.equal(formatarDataHora(SABADO_10H_SP, 'America/Sao_Paulo'), 'sáb., 05/12 · 10:00');
  assert.equal(formatarDataHora(SABADO_10H_SP, 'America/Manaus'), 'sáb., 05/12 · 09:00');
  assert.equal(formatarHora(SABADO_10H_SP, 'America/Sao_Paulo'), '10:00');
});

test('a virada do dia segue o fuso', () => {
  assert.equal(formatarData(new Date('2026-12-06T01:30:00Z'), 'America/Sao_Paulo'), '05/12/2026');
});

test('aceita a data como texto ISO, que é como ela chega na tela', () => {
  assert.equal(formatarDataHora('2026-12-05T13:00:00.000Z'), 'sáb., 05/12 · 10:00');
});

test('telefone brasileiro ganha DDI, DDD e hífen; os outros, só o +', () => {
  assert.equal(formatarTelefone('5511999990000'), '+55 11 99999-0000');
  assert.equal(formatarTelefone('551133334444'), '+55 11 3333-4444');
  assert.equal(formatarTelefone('14155550123'), '+14155550123');
  assert.equal(formatarTelefone(null), 'sem telefone');
});

test('a inicial do avatar vem do nome, e sem nome é um ponto de interrogação', () => {
  assert.equal(inicial(' marina souza'), 'M');
  assert.equal(inicial(null), '?');
  assert.equal(inicial('  '), '?');
});

test('a duração sai curta, em segundos, minutos ou horas, e sem valor é um travessão', () => {
  assert.equal(formatarDuracao(45), '45s');
  assert.equal(formatarDuracao(130), '2m10s');
  assert.equal(formatarDuracao(3900), '1h05m');
  assert.equal(formatarDuracao(null), '—');
});

test('o percentual é inteiro, e sem valor é um travessão', () => {
  assert.equal(formatarPercentual(0.875), '88%');
  assert.equal(formatarPercentual(0), '0%');
  assert.equal(formatarPercentual(null), '—');
});
