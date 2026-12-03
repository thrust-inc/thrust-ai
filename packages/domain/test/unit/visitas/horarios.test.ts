import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularHorarios, formatarNoFuso, ANTECEDENCIA_VISITA_MS, HORIZONTE_VISITA_DIAS } from '../../../src/index.ts';

// Segunda-feira, 30/11/2026, 12:00 em São Paulo (15:00 UTC).
const AGORA = new Date('2026-11-30T15:00:00Z');
const SP = 'America/Sao_Paulo';
const janela = (diaSemana: number, horaInicio: string, horaFim: string, duracaoSlotMin = 60) => ({
  diaSemana,
  horaInicio,
  horaFim,
  duracaoSlotMin,
});
const iso = (d: Date, fuso = SP) => formatarNoFuso(d, fuso).iso;

test('parâmetros da A7: antecedência de 2 h e horizonte de 14 dias', () => {
  assert.equal(ANTECEDENCIA_VISITA_MS, 2 * 3600_000);
  assert.equal(HORIZONTE_VISITA_DIAS, 14);
});

test('os horários saem das janelas, no fuso do produto, de hora em hora', () => {
  const h = calcularHorarios({ janelas: [janela(2, '09:00', '12:00')], bloqueios: [], fuso: SP, agora: AGORA });
  // Terças-feiras dentro dos 14 dias: 01/12 e 08/12.
  assert.deepEqual(
    h.map((d) => iso(d)),
    [
      '2026-12-01T09:00:00-03:00',
      '2026-12-01T10:00:00-03:00',
      '2026-12-01T11:00:00-03:00',
      '2026-12-08T09:00:00-03:00',
      '2026-12-08T10:00:00-03:00',
      '2026-12-08T11:00:00-03:00',
    ],
  );
});

test('o horário precisa caber inteiro na janela', () => {
  const h = calcularHorarios({ janelas: [janela(2, '09:00', '10:30', 45)], bloqueios: [], fuso: SP, agora: AGORA });
  assert.deepEqual(
    h.slice(0, 2).map((d) => iso(d)),
    ['2026-12-01T09:00:00-03:00', '2026-12-01T09:45:00-03:00'],
  );
  assert.equal(h.length, 4);
});

test('antecedência mínima de 2 horas', () => {
  // Hoje, segunda, das 12h às 18h: às 12h, o primeiro horário possível é 14h.
  const h = calcularHorarios({ janelas: [janela(1, '12:00', '18:00')], bloqueios: [], fuso: SP, agora: AGORA });
  assert.equal(iso(h[0]!), '2026-11-30T14:00:00-03:00');
});

test('horizonte de 14 dias', () => {
  const h = calcularHorarios({ janelas: [janela(1, '12:00', '13:00')], bloqueios: [], fuso: SP, agora: AGORA });
  // Segundas: 30/11 (12h já passou da antecedência), 07/12 e 14/12. 14/12 às 12h é exatamente o limite.
  assert.deepEqual(
    h.map((d) => iso(d)),
    ['2026-12-07T12:00:00-03:00', '2026-12-14T12:00:00-03:00'],
  );
});

test('bloqueios tiram os horários que se sobrepõem a eles', () => {
  const h = calcularHorarios({
    janelas: [janela(2, '09:00', '12:00')],
    bloqueios: [
      { inicio: new Date('2026-12-01T12:30:00Z'), fim: new Date('2026-12-01T13:30:00Z') }, // 9h30 às 10h30 local
      { inicio: new Date('2026-12-08T00:00:00Z'), fim: new Date('2026-12-09T00:00:00Z') }, // dia 08 inteiro
    ],
    fuso: SP,
    agora: AGORA,
  });
  assert.deepEqual(
    h.map((d) => iso(d)),
    ['2026-12-01T11:00:00-03:00'],
  );
});

test('produto em Manaus: a janela é na hora de Manaus (UTC−4)', () => {
  const h = calcularHorarios({
    janelas: [janela(2, '10:00', '11:00')],
    bloqueios: [],
    fuso: 'America/Manaus',
    agora: AGORA,
  });
  assert.equal(h[0]!.toISOString(), '2026-12-01T14:00:00.000Z');
  assert.equal(iso(h[0]!, 'America/Manaus'), '2026-12-01T10:00:00-04:00');
});

test('o dia da semana é o do fuso do produto, não o de UTC', () => {
  // Domingo 23h em Manaus já é segunda em UTC.
  const agora = new Date('2026-11-29T12:00:00Z');
  const h = calcularHorarios({ janelas: [janela(0, '22:00', '23:00')], bloqueios: [], fuso: 'America/Manaus', agora });
  assert.equal(iso(h[0]!, 'America/Manaus'), '2026-11-29T22:00:00-04:00');
  assert.equal(formatarNoFuso(h[0]!, 'America/Manaus').diaSemana, 'domingo');
});
