import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alternarGrupo, lerPreferencias } from '../../app/(painel)/atendimento/conversas/preferencias.ts';

test('sem nada guardado, a equipe e o agente ficam abertos, e as encerradas e a triagem, fechadas', () => {
  assert.deepEqual(lerPreferencias(null), { fechados: ['encerrada', 'triagem'], filtro: undefined });
});

test('o que foi guardado volta igual', () => {
  const p = { fechados: ['ativa'], filtro: 'parados' as const };
  assert.deepEqual(lerPreferencias(JSON.stringify(p)), p);
  assert.deepEqual(lerPreferencias('{"fechados":[]}'), { fechados: [], filtro: undefined });
});

test('valor estragado ou de outra versão não quebra a lista', () => {
  for (const valor of ['', '{', 'null', '3', '{"fechados":"ativa"}']) {
    assert.deepEqual(lerPreferencias(valor), lerPreferencias(null), valor);
  }
  assert.deepEqual(lerPreferencias('{"fechados":["ativa",3,"outro"],"filtro":"qualquer"}'), {
    fechados: ['ativa'],
    filtro: undefined,
  });
});

test('alternar fecha o grupo aberto e abre o fechado, sem mexer nos outros', () => {
  const p = lerPreferencias(null);
  const fechado = alternarGrupo(p, 'com_humano');
  assert.deepEqual(fechado.fechados, ['encerrada', 'triagem', 'com_humano']);
  assert.deepEqual(alternarGrupo(fechado, 'com_humano').fechados, ['encerrada', 'triagem']);
});
