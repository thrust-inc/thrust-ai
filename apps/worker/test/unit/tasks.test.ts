import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCrontab } from 'graphile-worker';
import { criarTasks, CRONTAB } from '../../src/tasks/index.ts';

test('o crontab é válido e só aponta para tasks registradas', () => {
  const tasks = criarTasks({} as never);
  for (const item of parseCrontab(CRONTAB)) assert.ok(item.task in tasks, item.task);
});

test('a sincronização de templates roda a cada 5 minutos, sem repetir a tentativa que falhou', () => {
  const item = parseCrontab(CRONTAB).find((i) => i.task === 'sincronizarTemplates');
  assert.ok(item);
  assert.deepEqual(item.minutes, [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
  assert.equal(item.hours.length, 24);
  assert.equal(item.options.maxAttempts, 1);
});
