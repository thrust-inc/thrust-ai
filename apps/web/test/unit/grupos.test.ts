import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agrupar } from '../../app/(painel)/atendimento/conversas/grupos.ts';

const conversa = (id: string, status: 'ativa' | 'com_humano' | 'encerrada') => ({ id, status });

test('cada conversa fica no grupo de quem está com ela, na ordem em que chegou', () => {
  const grupos = agrupar([
    conversa('espera', 'com_humano'),
    conversa('respondida', 'com_humano'),
    conversa('agente', 'ativa'),
    conversa('fim', 'encerrada'),
    conversa('agente 2', 'ativa'),
  ]);
  assert.deepEqual(
    grupos.map((g) => [g.rotulo, g.conversas.map((c) => c.id)]),
    [
      ['Com a equipe', ['espera', 'respondida']],
      ['Com o agente', ['agente', 'agente 2']],
      ['Encerradas', ['fim']],
    ],
  );
});

test('sem conversa, os grupos da equipe e do agente continuam na lista, e o das encerradas some', () => {
  assert.deepEqual(
    agrupar([]).map((g) => g.rotulo),
    ['Com a equipe', 'Com o agente'],
  );
});
