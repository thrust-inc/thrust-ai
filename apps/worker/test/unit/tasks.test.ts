import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCrontab } from 'graphile-worker';
import { criarTasks, CRONTAB } from '../../src/tasks/index.ts';

test('o crontab é válido e só aponta para tasks registradas', () => {
  const tasks = criarTasks({} as never);
  for (const item of parseCrontab(CRONTAB)) assert.ok(item.task in tasks, item.task);
});
