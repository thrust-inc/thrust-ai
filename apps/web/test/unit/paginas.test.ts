import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FILTROS_TRIAGEM,
  ROTULO_TRIAGEM,
  naTriagem,
  situacaoNaTriagem,
  lerFiltro,
  lerPagina,
} from '../../app/(painel)/atendimento/conversas/paginas.ts';

test('a página da URL é um número inteiro a partir de 1; o resto vira a primeira', () => {
  assert.equal(lerPagina('3'), 3);
  for (const valor of ['0', '-1', '1.5', '2x', '', null, undefined, '99999999999999999999']) {
    assert.equal(lerPagina(valor), 1, String(valor));
  }
});

test('o filtro da URL desconhecido ou ausente é a Triagem inteira', () => {
  assert.equal(lerFiltro('parados'), 'parados');
  for (const valor of ['qualquer', '', null, undefined]) assert.equal(lerFiltro(valor), undefined, String(valor));
});

test('o endereço leva o filtro e a página, e o que é padrão não aparece', () => {
  const t = '/api/triagem';
  assert.equal(naTriagem(t, {}), t);
  assert.equal(naTriagem(t, { pagina: 1 }), t);
  assert.equal(naTriagem(t, { pagina: 2 }), `${t}?pagina=2`);
  assert.equal(naTriagem(t, { filtro: 'parados', pagina: 2 }), `${t}?filtro=parados&pagina=2`);
});

test('os dois filtros dividem os estados da Triagem, sem sobra nem repetição', () => {
  const estados = FILTROS_TRIAGEM.flatMap((f) => [...f.estados]);
  assert.deepEqual(estados.sort(), Object.keys(ROTULO_TRIAGEM).sort());
});

test('a linha da Triagem diz quantas respostas o lead deu, e se parou', () => {
  const linha = (triagem: 'em_andamento' | 'parada', respostas: number) => situacaoNaTriagem({ triagem, respostas });
  assert.equal(linha('em_andamento', 0), 'Sem resposta ainda');
  assert.equal(linha('em_andamento', 1), '1 resposta');
  assert.equal(linha('em_andamento', 2), '2 respostas');
  assert.equal(linha('parada', 0), 'Sem resposta · parou');
  assert.equal(linha('parada', 2), '2 respostas · parou');
});
