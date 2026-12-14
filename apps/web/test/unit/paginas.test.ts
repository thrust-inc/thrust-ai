import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comPagina, lerPagina } from '../../app/(painel)/atendimento/conversas/paginas.ts';

test('a página da URL é um número inteiro a partir de 1; o resto vira a primeira', () => {
  assert.equal(lerPagina('3'), 3);
  for (const valor of ['0', '-1', '1.5', '2x', '', null, undefined, '99999999999999999999']) {
    assert.equal(lerPagina(valor), 1, String(valor));
  }
});

test('a primeira página não aparece no endereço', () => {
  assert.equal(comPagina('/atendimento/triagem', 1), '/atendimento/triagem');
  assert.equal(comPagina('/atendimento/triagem', 2), '/atendimento/triagem?pagina=2');
});
