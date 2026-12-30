import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comoRespondeu, opcoesAtivas, resumoDasOpcoes, type MensagemComOpcoes } from '../../lib/opcoes.ts';

const botoes = {
  objetivo: 'moradia',
  formato: 'botoes' as const,
  itens: [
    { id: 'moradia:aluguel', rotulo: 'Aluguel' },
    { id: 'moradia:familia', rotulo: 'Com a família' },
  ],
};
const lista = {
  objetivo: 'renda',
  formato: 'lista' as const,
  itens: [1, 2, 3, 4, 5].map((n) => ({ id: `renda:faixa_${n}`, rotulo: `Faixa ${n}` })),
};
const m = (id: string, direcao: 'entrada' | 'saida', extra: Partial<MensagemComOpcoes> = {}): MensagemComOpcoes => ({
  id,
  direcao,
  opcoes: null,
  opcaoId: null,
  ...extra,
});

test('o resumo diz o formato e quantas opções saíram', () => {
  assert.equal(resumoDasOpcoes(botoes), '2 botões');
  assert.equal(resumoDasOpcoes({ ...botoes, itens: botoes.itens.slice(0, 1) }), '1 botão');
  assert.equal(resumoDasOpcoes(lista), 'lista de 5');
});

test('a resposta do lead diz se ele tocou no botão, na lista, ou escreveu', () => {
  const conversa = [
    m('1', 'entrada'),
    m('2', 'saida', { opcoes: botoes }),
    m('3', 'entrada', { opcaoId: 'moradia:aluguel' }),
    m('4', 'saida', { opcoes: lista }),
    m('5', 'entrada'),
    m('6', 'saida'),
    m('7', 'entrada'),
    m('8', 'entrada', { opcaoId: 'renda:faixa_2' }),
  ];
  assert.deepEqual(
    conversa.map((_, i) => comoRespondeu(conversa, i)),
    [null, null, 'tocou no botão', null, 'escreveu', null, null, 'tocou na lista'],
  );
});

test('marcador interno entre a pergunta e a resposta não conta como mensagem enviada', () => {
  const conversa = [m('1', 'saida', { opcoes: botoes }), m('2', 'saida', { interna: true }), m('3', 'entrada')];
  assert.equal(comoRespondeu(conversa, 2), 'escreveu');
});

test('toque numa opção que não está em nenhuma mensagem lida aparece como toque em botão', () => {
  assert.equal(comoRespondeu([m('1', 'entrada', { opcaoId: 'quero_um_horario' })], 0), 'tocou no botão');
});

test('só as opções da última mensagem enviada ficam ativas, e só até o lead responder', () => {
  const pergunta = m('2', 'saida', { opcoes: botoes });
  assert.equal(opcoesAtivas([m('1', 'entrada'), pergunta]), '2');
  assert.equal(opcoesAtivas([pergunta, m('3', 'entrada')]), null);
  assert.equal(opcoesAtivas([pergunta, m('3', 'saida')]), null);
  assert.equal(opcoesAtivas([pergunta, m('3', 'saida', { interna: true })]), '2');
  assert.equal(opcoesAtivas([]), null);
});
