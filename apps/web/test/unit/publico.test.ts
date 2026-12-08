import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ipDe, origemValida } from '../../lib/publico.ts';

const BASE = 'https://painel.thrust.test';
const pedido = (headers: Record<string, string>) =>
  new Request(`${BASE}/api/convite/aceitar`, { method: 'POST', headers });

test('a origem tem de ser a do próprio painel', () => {
  assert.equal(origemValida(pedido({ origin: BASE }), BASE), true);
  assert.equal(origemValida(pedido({ origin: BASE }), `${BASE}/`), true);
});

test('origem de outro site, sem origem ou malformada é recusada', () => {
  for (const origin of ['https://outro.test', 'http://painel.thrust.test', `${BASE}.evil.test`, 'null', '']) {
    assert.equal(origemValida(pedido(origin ? { origin } : {}), BASE), false, origin);
  }
  // O Referer não substitui a origem.
  assert.equal(origemValida(pedido({ referer: `${BASE}/convite` }), BASE), false);
});

test('o IP vem do cabeçalho do balanceador, e sem ele todos caem na mesma chave', () => {
  assert.equal(ipDe(new Headers({ 'do-connecting-ip': ' 203.0.113.9 ' })), '203.0.113.9');
  assert.equal(ipDe(new Headers({ 'x-forwarded-for': '203.0.113.9' })), 'desconhecido');
});
