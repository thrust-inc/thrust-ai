import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { assinaturaMetaValida } from '../../src/index.ts';

const SEGREDO = 'app-secret';
const corpo = '{"object":"whatsapp_business_account","entry":[]}';
const assinatura = (c: string, s = SEGREDO) => `sha256=${createHmac('sha256', s).update(c).digest('hex')}`;

test('aceita o HMAC-SHA256 do corpo bruto com o app secret', () => {
  assert.equal(assinaturaMetaValida(corpo, assinatura(corpo), SEGREDO), true);
});

test('recusa assinatura ausente, malformada, de outro segredo ou de outro corpo', () => {
  for (const cabecalho of [
    undefined,
    '',
    'abc',
    'sha256=',
    'sha256=zz',
    assinatura(corpo, 'outro'),
    assinatura(`${corpo} `),
  ]) {
    assert.equal(assinaturaMetaValida(corpo, cabecalho, SEGREDO), false, String(cabecalho));
  }
});

test('sem app secret configurado, nada é aceito', () => {
  assert.equal(assinaturaMetaValida(corpo, assinatura(corpo, ''), ''), false);
});
