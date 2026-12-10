import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comRepeticao } from '../../src/repetir.ts';

const semEspera = async () => {};

test('a operação que passa de primeira roda uma vez só', async () => {
  let chamadas = 0;
  const r = await comRepeticao(async () => ++chamadas, { esperar: semEspera });
  assert.deepEqual([r, chamadas], [1, 1]);
});

test('a falha passageira é repetida, com a espera crescendo, até passar', async () => {
  let chamadas = 0;
  const esperas: number[] = [];
  const r = await comRepeticao(
    async () => {
      if (++chamadas < 3) throw new Error('Unable to start a transaction in the given time.');
      return 'gravado';
    },
    { esperar: async (ms) => void esperas.push(ms), avisar: () => {} },
  );
  assert.deepEqual([r, chamadas], ['gravado', 3]);
  assert.equal(esperas.length, 2);
  assert.ok(esperas[1]! > esperas[0]!);
});

test('depois da última tentativa, o erro original sobe', async () => {
  let chamadas = 0;
  await assert.rejects(
    comRepeticao(
      async () => {
        chamadas++;
        throw new Error('banco fora do ar');
      },
      { tentativas: 3, esperar: semEspera, avisar: () => {} },
    ),
    /banco fora do ar/,
  );
  assert.equal(chamadas, 3);
});
