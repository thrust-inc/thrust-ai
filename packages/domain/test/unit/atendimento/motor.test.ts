import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerDefinicaoModelo, calcularAndamento, avaliarRegistro } from '../../../src/index.ts';

// Ordem: nome, moradia, renda, convite. O convite só depois da renda; consultarProduto só depois do nome.
const TESTE = JSON.parse(readFileSync(new URL('./modelos/teste.json', import.meta.url), 'utf8'));
const definicao = lerDefinicaoModelo(TESTE);
const TODAS = ['responder', 'consultarProduto', 'transferirParaHumano'];

test('na conversa nova, o objetivo da vez é o primeiro da definição', () => {
  const a = calcularAndamento(definicao, {});
  assert.equal(a.objetivoDaVez?.chave, 'nome');
  assert.equal(a.objetivoDaVez?.falaExemplo, 'Como posso te chamar?');
  assert.equal(a.proximo?.chave, 'moradia');
  assert.deepEqual(a.pendentes, ['nome', 'moradia', 'renda', 'convite']);
  assert.deepEqual(a.respondidos, []);
});

test('a cada resposta, o objetivo da vez é o primeiro pendente, na ordem da definição', () => {
  const a = calcularAndamento(definicao, { nome: 'Marina' });
  assert.equal(a.objetivoDaVez?.chave, 'moradia');
  assert.deepEqual(
    a.objetivoDaVez?.opcoes.map((o) => o.valor),
    ['aluguel', 'familia', 'propria'],
  );
  assert.equal(a.proximo?.chave, 'renda');
  assert.deepEqual(a.pendentes, ['moradia', 'renda', 'convite']);
  assert.deepEqual(a.respondidos, [{ chave: 'nome', valor: 'Marina' }]);
});

test('o que o lead adiantou conta como respondido e não volta a ser perguntado', () => {
  // Chegou dizendo a renda, antes do nome.
  const chegada = calcularAndamento(definicao, { renda: 'ate_4000' });
  assert.equal(chegada.objetivoDaVez?.chave, 'nome');
  assert.equal(chegada.proximo?.chave, 'moradia');
  assert.deepEqual(chegada.pendentes, ['nome', 'moradia', 'convite']);

  // Depois de nome e moradia, a renda é pulada: a vez é do convite.
  const depois = calcularAndamento(definicao, { renda: 'ate_4000', nome: 'Marina', moradia: 'aluguel' });
  assert.equal(depois.objetivoDaVez?.chave, 'convite');
  assert.equal(depois.proximo, null);
  assert.deepEqual(
    depois.respondidos.map((r) => r.chave),
    ['nome', 'moradia', 'renda'],
  );
});

test('com tudo respondido, não há objetivo da vez', () => {
  const a = calcularAndamento(definicao, { nome: 'Marina', moradia: 'aluguel', renda: 'ate_4000', convite: 'aceitou' });
  assert.equal(a.objetivoDaVez, null);
  assert.equal(a.proximo, null);
  assert.deepEqual(a.pendentes, []);
});

test('a ferramenta travada só é liberada quando os objetivos da trava estão respondidos', () => {
  assert.deepEqual(calcularAndamento(definicao, {}).ferramentas, ['responder', 'transferirParaHumano']);
  assert.deepEqual(calcularAndamento(definicao, { moradia: 'aluguel' }).ferramentas, [
    'responder',
    'transferirParaHumano',
  ]);
  assert.deepEqual(calcularAndamento(definicao, { nome: 'Marina' }).ferramentas, TODAS);
});

test('a definição mais nova vale para a conversa em andamento, sem perder o que já foi respondido', () => {
  const respostas = { nome: 'Marina', moradia: 'aluguel', renda: 'ate_4000', fgts: 'sim' };
  // Entra um objetivo novo no meio, a renda muda de faixas e "fgts" não existe na definição.
  const nova = structuredClone(TESTE);
  nova.objetivos.splice(1, 0, { chave: 'compra', dado: 'Com quem o lead compra' });
  nova.objetivos[3].opcoes = [
    { valor: 'ate_2500', rotulo: 'Até R$ 2.500' },
    { valor: 'acima_2500', rotulo: 'Acima de R$ 2.500' },
  ];
  const a = calcularAndamento(lerDefinicaoModelo(nova), respostas);
  assert.equal(a.objetivoDaVez?.chave, 'compra');
  // A resposta de renda não é mais uma das opções: o objetivo volta a ficar pendente.
  assert.deepEqual(a.pendentes, ['compra', 'renda', 'convite']);
  assert.deepEqual(a.respondidos, [
    { chave: 'nome', valor: 'Marina' },
    { chave: 'moradia', valor: 'aluguel' },
  ]);
});

test('o registro vale para qualquer objetivo sem trava, mesmo fora da vez', () => {
  assert.deepEqual(avaliarRegistro(definicao, {}, { chave: 'renda', valor: 'ate_4000' }), {
    ok: true,
    valor: 'ate_4000',
  });
  assert.deepEqual(avaliarRegistro(definicao, {}, { chave: 'nome', valor: '  Marina ' }), {
    ok: true,
    valor: 'Marina',
  });
});

test('o registro de um objetivo travado é recusado, com o que falta responder antes', () => {
  assert.deepEqual(avaliarRegistro(definicao, { nome: 'Marina' }, { chave: 'convite', valor: 'aceitou' }), {
    ok: false,
    motivo: 'travado',
    faltam: ['renda'],
  });
  assert.deepEqual(avaliarRegistro(definicao, { renda: 'ate_4000' }, { chave: 'convite', valor: 'aceitou' }), {
    ok: true,
    valor: 'aceitou',
  });
});

test('o registro recusa objetivo que não existe, valor fora das opções e resposta vazia', () => {
  assert.deepEqual(avaliarRegistro(definicao, {}, { chave: 'fgts', valor: 'sim' }), {
    ok: false,
    motivo: 'objetivo_desconhecido',
    objetivos: ['nome', 'moradia', 'renda', 'convite'],
  });
  assert.deepEqual(avaliarRegistro(definicao, {}, { chave: 'renda', valor: '3 mil' }), {
    ok: false,
    motivo: 'opcao_invalida',
    opcoes: ['ate_4000', 'acima_4000'],
  });
  assert.deepEqual(avaliarRegistro(definicao, {}, { chave: 'nome', valor: '   ' }), {
    ok: false,
    motivo: 'resposta_vazia',
  });
});
