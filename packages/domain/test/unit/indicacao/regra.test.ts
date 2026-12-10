import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indicacaoPermitida, INDICACOES, type Indicacao } from '../../../src/indicacao/regra.ts';

const A = 'tenant-a';
const B = 'tenant-b';
const permite = (origem: Indicacao, destino: Indicacao, mesma: boolean) =>
  indicacaoPermitida({ indicacao: origem, tenantId: A }, { indicacao: destino, tenantId: mesma ? A : B });

// Os nove pares de origem e destino, com a mesma incorporadora e com incorporadoras diferentes.
const ESPERADO: Record<Indicacao, Record<Indicacao, { mesma: boolean; outra: boolean }>> = {
  nenhum: {
    nenhum: { mesma: false, outra: false },
    mesma_incorporadora: { mesma: false, outra: false },
    todos: { mesma: false, outra: false },
  },
  mesma_incorporadora: {
    nenhum: { mesma: false, outra: false },
    mesma_incorporadora: { mesma: true, outra: false },
    todos: { mesma: true, outra: false },
  },
  todos: {
    nenhum: { mesma: false, outra: false },
    mesma_incorporadora: { mesma: true, outra: false },
    todos: { mesma: true, outra: true },
  },
};

for (const origem of INDICACOES) {
  for (const destino of INDICACOES) {
    test(`origem ${origem}, destino ${destino}`, () => {
      assert.equal(permite(origem, destino, true), ESPERADO[origem][destino].mesma, 'mesma incorporadora');
      assert.equal(permite(origem, destino, false), ESPERADO[origem][destino].outra, 'outra incorporadora');
    });
  }
}

test('os três valores do campo, com nenhum como padrão', () => {
  assert.deepEqual([...INDICACOES], ['nenhum', 'mesma_incorporadora', 'todos']);
});
