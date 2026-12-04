import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conferirUrlEvals } from '../../src/banco.ts';

test('aceita só um banco local com nome terminado em _evals', () => {
  for (const host of ['localhost', '127.0.0.1', '[::1]']) {
    assert.doesNotThrow(() => conferirUrlEvals(`postgresql://thrust:thrust@${host}:54329/thrust_evals`), host);
  }
});

test('recusa um banco remoto, mesmo com nome terminado em _evals', () => {
  assert.throws(
    () =>
      conferirUrlEvals('postgresql://doadmin:x@thrust-staging-db-do-user-1.db.ondigitalocean.com:25060/thrust_evals'),
    /local/,
  );
});

test('recusa um banco local com outro nome', () => {
  assert.throws(() => conferirUrlEvals('postgresql://thrust:thrust@localhost:54329/thrust'), /_evals/);
  assert.throws(() => conferirUrlEvals('postgresql://thrust:thrust@localhost:54329/thrust_evals_x'), /_evals/);
});
