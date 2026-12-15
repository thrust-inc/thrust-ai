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
  assert.ok(CRONTAB.split('\n').some((linha) => linha.startsWith('*/5 * * * * sincronizarTemplates')));
  assert.equal(item.options.maxAttempts, 1);
  // A mesma chave da subida do worker: uma execução toma o lugar da outra, sem acumular job que falhou.
  assert.equal(item.options.jobKey, 'sincronizarTemplates');
});

test('a sincronização dos anúncios roda a cada 15 minutos, sem repetir a tentativa que falhou', () => {
  const item = parseCrontab(CRONTAB).find((i) => i.task === 'sincronizarAnuncios');
  assert.ok(item);
  assert.ok(CRONTAB.split('\n').some((linha) => linha.startsWith('*/15 * * * * sincronizarAnuncios')));
  assert.equal(item.options.maxAttempts, 1);
  assert.equal(item.options.jobKey, 'sincronizarAnuncios');
});

test('a busca de mídia que o painel enfileira tem task registrada', () => {
  assert.ok('buscarMidia' in criarTasks({} as never));
});
