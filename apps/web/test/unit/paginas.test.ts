import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  comTriagem,
  naTriagem,
  lerEstado,
  lerPagina,
  lerTriagem,
} from '../../app/(painel)/atendimento/conversas/paginas.ts';

test('a página da URL é um número inteiro a partir de 1; o resto vira a primeira', () => {
  assert.equal(lerPagina('3'), 3);
  for (const valor of ['0', '-1', '1.5', '2x', '', null, undefined, '99999999999999999999']) {
    assert.equal(lerPagina(valor), 1, String(valor));
  }
});

test('o estado da URL desconhecido ou ausente é a aba inteira', () => {
  assert.equal(lerEstado('parou'), 'parou');
  for (const valor of ['qualquer', '', null, undefined]) assert.equal(lerEstado(valor), undefined, String(valor));
});

test('o endereço leva o estado e a página, e o que é padrão não aparece', () => {
  const t = '/api/triagem';
  assert.equal(naTriagem(t, {}), t);
  assert.equal(naTriagem(t, { pagina: 1 }), t);
  assert.equal(naTriagem(t, { pagina: 2 }), `${t}?pagina=2`);
  assert.equal(naTriagem(t, { estado: 'parou', pagina: 2 }), `${t}?estado=parou&pagina=2`);
});

test('a triagem aberta fica na URL, com o estado e a página, e os outros parâmetros continuam', () => {
  const busca = new URLSearchParams('lead=1');
  const aberta = comTriagem(busca, { aberta: true, estado: 'parou', pagina: 2 });
  assert.equal(aberta, '?lead=1&triagem=1&estado=parou&pagina=2');
  assert.deepEqual(lerTriagem(new URLSearchParams(aberta)), { aberta: true, estado: 'parou', pagina: 2 });
  assert.equal(comTriagem(new URLSearchParams(aberta), { aberta: false }), '?lead=1');
  assert.equal(comTriagem(new URLSearchParams(), { aberta: false }), '');
  assert.deepEqual(lerTriagem(new URLSearchParams()), { aberta: false, estado: undefined, pagina: 1 });
});
