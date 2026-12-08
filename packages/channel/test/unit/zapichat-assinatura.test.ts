import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { assinaturaZapichatValida } from '../../src/index.ts';

const SEGREDO = 'whsec_teste';
const AGORA = new Date(1785965632 * 1000);
const T = 1785965632;
const corpo = '{"event":"message.received","channel_id":"aa665bbb","data":{}}';
const hmac = (t: number | string, c: string, s = SEGREDO) => createHmac('sha256', s).update(`${t}.${c}`).digest('hex');
const cabecalho = (t: number | string = T, c = corpo, s = SEGREDO) => `t=${t},v1=${hmac(t, c, s)}`;

test('aceita o HMAC-SHA256 de "timestamp.corpo bruto" com o segredo do webhook', () => {
  assert.equal(assinaturaZapichatValida(corpo, cabecalho(), SEGREDO, AGORA), true);
});

test('aceita os campos do cabeçalho em outra ordem', () => {
  assert.equal(assinaturaZapichatValida(corpo, `v1=${hmac(T, corpo)},t=${T}`, SEGREDO, AGORA), true);
});

test('recusa assinatura ausente, malformada, de outro segredo ou de outro corpo', () => {
  for (const c of [
    undefined,
    '',
    'abc',
    `t=${T}`,
    `v1=${hmac(T, corpo)}`,
    `t=${T},v1=`,
    `t=${T},v1=zz`,
    `t=abc,v1=${hmac('abc', corpo)}`,
    cabecalho(T, corpo, 'outro'),
    cabecalho(T, `${corpo} `),
  ]) {
    assert.equal(assinaturaZapichatValida(corpo, c, SEGREDO, AGORA), false, String(c));
  }
});

test('o carimbo entra no que é assinado: trocar só o t invalida', () => {
  assert.equal(assinaturaZapichatValida(corpo, `t=${T + 1},v1=${hmac(T, corpo)}`, SEGREDO, AGORA), false);
});

test('recusa fora da janela de 5 minutos, para trás e para a frente', () => {
  assert.equal(assinaturaZapichatValida(corpo, cabecalho(T - 300), SEGREDO, AGORA), true);
  assert.equal(assinaturaZapichatValida(corpo, cabecalho(T + 300), SEGREDO, AGORA), true);
  assert.equal(assinaturaZapichatValida(corpo, cabecalho(T - 301), SEGREDO, AGORA), false);
  assert.equal(assinaturaZapichatValida(corpo, cabecalho(T + 301), SEGREDO, AGORA), false);
});

test('sem segredo configurado, nada é aceito', () => {
  assert.equal(assinaturaZapichatValida(corpo, cabecalho(T, corpo, ''), '', AGORA), false);
});
