import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarEnvio, type EstadoEnvio } from '../../../src/index.ts';

const agora = new Date('2026-12-01T12:00:00Z');
const horasAtras = (h: number) => new Date(agora.getTime() - h * 3600_000);

const conversa = (o: Partial<EstadoEnvio> = {}): EstadoEnvio => ({
  status: 'ativa',
  dataUltimaEntrada: horasAtras(1),
  dataOptOut: null,
  dataPedidoOptOut: null,
  ...o,
});

test('janela aberta: resposta ao lead e mensagem da Thrust passam', () => {
  assert.deepEqual(validarEnvio(conversa(), 'lead', agora), { ok: true });
  assert.deepEqual(validarEnvio(conversa(), 'thrust', agora), { ok: true });
});

test('a janela de 24 h conta da última mensagem do lead', () => {
  assert.deepEqual(validarEnvio(conversa({ dataUltimaEntrada: horasAtras(23.99) }), 'lead', agora), { ok: true });
  assert.deepEqual(validarEnvio(conversa({ dataUltimaEntrada: horasAtras(24) }), 'lead', agora), {
    ok: false,
    codigo: 'janela_fechada',
  });
  assert.deepEqual(validarEnvio(conversa({ dataUltimaEntrada: null }), 'lead', agora), {
    ok: false,
    codigo: 'janela_fechada',
  });
});

test('opt-out bloqueia só o que a Thrust inicia', () => {
  const comOptOut = conversa({ dataOptOut: horasAtras(2) });
  assert.deepEqual(validarEnvio(comOptOut, 'thrust', agora), { ok: false, codigo: 'opt_out' });
  assert.deepEqual(validarEnvio(comOptOut, 'lead', agora), { ok: true });
});

test('com o pedido de opt-out pendente, nada iniciado pela Thrust sai (B7)', () => {
  const comPedido = conversa({ dataPedidoOptOut: horasAtras(0.5) });
  assert.deepEqual(validarEnvio(comPedido, 'thrust', agora), { ok: false, codigo: 'opt_out' });
  assert.deepEqual(validarEnvio(comPedido, 'lead', agora), { ok: true });
});

test('a janela fechada vem antes do opt-out', () => {
  const ambos = conversa({ dataUltimaEntrada: horasAtras(30), dataOptOut: horasAtras(2) });
  assert.deepEqual(validarEnvio(ambos, 'thrust', agora), { ok: false, codigo: 'janela_fechada' });
});
