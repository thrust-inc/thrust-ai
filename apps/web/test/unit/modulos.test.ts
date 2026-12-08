import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abasDeUsuarios, modulosVisiveis } from '../../lib/modulos.ts';

const hrefs = (itens: { href: string }[]) => itens.map((i) => i.href);

test('o Atendimento aparece para todos, e Usuários só para quem gere pessoas, papéis ou clientes', () => {
  assert.deepEqual(hrefs(modulosVisiveis(['conversas.responder', 'alertas.ver'])), ['/atendimento']);
  for (const permissao of ['usuarios.gerir', 'papeis.gerir', 'tenants.gerir']) {
    assert.deepEqual(hrefs(modulosVisiveis([permissao])), ['/atendimento', '/usuarios'], permissao);
  }
});

test('cada aba de Usuários aparece com a permissão dela', () => {
  assert.deepEqual(hrefs(abasDeUsuarios([])), []);
  assert.deepEqual(hrefs(abasDeUsuarios(['usuarios.gerir'])), ['/usuarios/pessoas']);
  assert.deepEqual(hrefs(abasDeUsuarios(['papeis.gerir'])), ['/usuarios/papeis']);
  assert.deepEqual(hrefs(abasDeUsuarios(['usuarios.gerir', 'papeis.gerir', 'tenants.gerir'])), [
    '/usuarios/pessoas',
    '/usuarios/papeis',
    '/usuarios/clientes',
  ]);
});
