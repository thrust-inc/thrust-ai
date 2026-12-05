import { test } from 'node:test';
import assert from 'node:assert/strict';
import { destinoSeguro } from '../../lib/destino.ts';

test('caminho do próprio painel é mantido, com a query', () => {
  assert.equal(destinoSeguro('/simulador'), '/simulador');
  assert.equal(destinoSeguro('/conversas/123?aba=notas'), '/conversas/123?aba=notas');
});

test('destino que o navegador leria como outro site vira a página inicial', () => {
  for (const de of [
    'https://exemplo.com',
    '//exemplo.com',
    '/\\exemplo.com',
    '/\\/exemplo.com',
    'exemplo.com',
    'javascript:alert(1)',
    '/\t/exemplo.com',
    '/\n/exemplo.com',
    '',
  ]) {
    assert.equal(destinoSeguro(de), '/', JSON.stringify(de));
  }
});

test('valor ausente ou repetido na URL vira a página inicial', () => {
  assert.equal(destinoSeguro(undefined), '/');
  assert.equal(destinoSeguro(['/a', '/b']), '/');
});

test('o login não é destino de si mesmo', () => {
  assert.equal(destinoSeguro('/login'), '/');
  assert.equal(destinoSeguro('/login?de=/x'), '/');
});
