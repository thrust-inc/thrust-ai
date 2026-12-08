// Templates dos envios de visita: a finalidade sai do nome, e as variáveis saem do texto da Meta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  lerNomeDoTemplate,
  variaveisDoCorpo,
  renderizarTemplate,
  statusDeAprovacao,
  escolherTemplate,
} from '../../../src/index.ts';

test('a finalidade vem do nome do template, com sufixo de versão opcional', () => {
  assert.deepEqual(lerNomeDoTemplate('visita_confirmacao'), { finalidade: 'confirmacao', versao: 1 });
  assert.deepEqual(lerNomeDoTemplate('visita_lembrete'), { finalidade: 'lembrete', versao: 1 });
  assert.deepEqual(lerNomeDoTemplate('visita_verificacao_1'), { finalidade: 'verificacao_1', versao: 1 });
  assert.deepEqual(lerNomeDoTemplate('visita_verificacao_1_v2'), { finalidade: 'verificacao_1', versao: 2 });
  assert.deepEqual(lerNomeDoTemplate('visita_verificacao_2_v10'), { finalidade: 'verificacao_2', versao: 10 });
});

test('nome fora da convenção não tem finalidade', () => {
  for (const nome of [
    'visita_verificacao_10',
    'visita_verificacao_3',
    'visita_confirmacao_nova',
    'visita_confirmacao_v',
    'promo_visita_confirmacao',
    'Visita_Confirmacao',
    'boas_vindas',
    '',
  ]) {
    assert.equal(lerNomeDoTemplate(nome), null, nome);
  }
});

test('as variáveis saem do corpo, na ordem em que aparecem e sem repetição', () => {
  assert.deepEqual(variaveisDoCorpo('Olá, {{nome}}! Visita ao {{produto}} às {{hora}}. Até lá, {{nome}}.'), [
    'nome',
    'produto',
    'hora',
  ]);
  assert.deepEqual(variaveisDoCorpo('Olá, {{ nome }}! Código {{1}}.'), ['nome', '1']);
  assert.deepEqual(variaveisDoCorpo('Sem variável.'), []);
});

test('o texto que o lead recebe troca cada variável pelo valor', () => {
  assert.equal(
    renderizarTemplate('Olá, {{nome}}! Visita ao {{ produto }}.\n\nAté lá, {{nome}}.', {
      nome: 'Marina',
      produto: 'Jardim Aurora',
    }),
    'Olá, Marina! Visita ao Jardim Aurora.\n\nAté lá, Marina.',
  );
});

test('só APPROVED vira aprovado; os outros status da Meta não liberam o envio', () => {
  assert.equal(statusDeAprovacao('APPROVED'), 'aprovado');
  assert.equal(statusDeAprovacao('PENDING'), 'pendente');
  assert.equal(statusDeAprovacao('REJECTED'), 'rejeitado');
  assert.equal(statusDeAprovacao('PAUSED'), 'pausado');
  assert.equal(statusDeAprovacao('DISABLED'), 'desativado');
  assert.equal(statusDeAprovacao('IN_APPEAL'), 'in_appeal');
  assert.notEqual(statusDeAprovacao('approved '), 'aprovado');
});

test('entre dois templates da mesma finalidade, vale o de versão mais alta', () => {
  const t = (nome: string) => ({ nome });
  assert.equal(
    escolherTemplate([t('visita_verificacao_1_v2'), t('visita_verificacao_1_v10'), t('visita_verificacao_1')])?.nome,
    'visita_verificacao_1_v10',
  );
  assert.equal(escolherTemplate([t('visita_lembrete')])?.nome, 'visita_lembrete');
  assert.equal(escolherTemplate([]), null);
});
