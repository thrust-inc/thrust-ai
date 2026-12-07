import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contarPorFiltro, filtrarConversas, lerFiltro } from '../../app/(painel)/atendimento/conversas/filtros.ts';

const conversa = (id: string, status: 'ativa' | 'com_humano' | 'encerrada', aguardandoResposta = false) => ({
  id,
  status,
  aguardandoResposta,
});

const LISTA = [
  conversa('espera', 'com_humano', true),
  conversa('respondida', 'com_humano'),
  conversa('agente', 'ativa'),
  conversa('encerrada', 'encerrada'),
];

const ids = (filtro: Parameters<typeof filtrarConversas>[1]) => filtrarConversas(LISTA, filtro).map((c) => c.id);

test('Todos mostra a lista inteira, na ordem em que chegou', () => {
  assert.deepEqual(ids('todos'), ['espera', 'respondida', 'agente', 'encerrada']);
});

test('IA mostra as conversas com o agente, e Humano as que estão com a equipe', () => {
  assert.deepEqual(ids('ia'), ['agente']);
  assert.deepEqual(ids('humano'), ['espera', 'respondida']);
});

test('Aguardando mostra só as que esperam resposta da equipe', () => {
  assert.deepEqual(ids('aguardando'), ['espera']);
});

test('a contagem de cada filtro bate com o que ele mostra', () => {
  assert.deepEqual(contarPorFiltro(LISTA), { todos: 4, ia: 1, humano: 2, aguardando: 1 });
});

test('o filtro da URL desconhecido ou ausente vira Todos', () => {
  assert.equal(lerFiltro('humano'), 'humano');
  assert.equal(lerFiltro('qualquer'), 'todos');
  assert.equal(lerFiltro(null), 'todos');
});
