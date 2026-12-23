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
  nova.objetivos.splice(1, 0, { chave: 'compra', titulo: 'Compra', dado: 'Com quem o lead compra' });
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

test('a resposta que leva ao especialista vira passagem: a conversa para de perguntar e só resta passar', () => {
  const a = calcularAndamento(definicao, { nome: 'Marina', moradia: 'propria' });
  assert.deepEqual(a.passagem, {
    motivo: 'imovel_proprio',
    origem: 'resposta',
    objetivo: 'moradia',
    fala: 'Isso pode mudar as regras no seu caso.',
  });
  assert.equal(a.objetivoDaVez, null);
  assert.equal(a.proximo, null);
  assert.deepEqual(a.pendentes, ['renda', 'convite']);
  assert.deepEqual(a.ferramentas, ['transferirParaHumano']);
});

test('com tudo respondido, a conclusão da definição é a passagem', () => {
  const a = calcularAndamento(definicao, { nome: 'Marina', moradia: 'aluguel', renda: 'ate_4000', convite: 'aceitou' });
  assert.deepEqual(a.passagem, { motivo: 'confirmar_horario', origem: 'conclusao', objetivo: null, fala: null });
  assert.deepEqual(a.ferramentas, ['transferirParaHumano']);
  assert.equal(calcularAndamento(definicao, { nome: 'Marina' }).passagem, null);
});

test('qualificado é quem respondeu os objetivos da qualificação sem resposta que leve ao especialista', () => {
  assert.equal(calcularAndamento(definicao, { nome: 'Marina', moradia: 'aluguel' }).qualificado, false);
  assert.equal(
    calcularAndamento(definicao, { nome: 'Marina', moradia: 'aluguel', renda: 'ate_4000' }).qualificado,
    true,
  );
  assert.equal(
    calcularAndamento(definicao, { nome: 'Marina', moradia: 'propria', renda: 'ate_4000' }).qualificado,
    false,
  );
  // A definição sem regra de qualificação não qualifica ninguém.
  const semRegra = structuredClone(TESTE);
  delete semRegra.qualificacao;
  assert.equal(
    calcularAndamento(lerDefinicaoModelo(semRegra), { nome: 'M', moradia: 'aluguel', renda: 'ate_4000' }).qualificado,
    false,
  );
});

test('o andamento conta quantos objetivos foram respondidos', () => {
  assert.equal(calcularAndamento(definicao, { renda: 'ate_4000', nome: 'Marina', fgts: 'sim' }).respondidos.length, 2);
});

test('a passagem que já aconteceu não é devida de novo: a conversa devolvida ao agente segue o roteiro', () => {
  const respostas = { nome: 'Marina', moradia: 'propria' };
  const a = calcularAndamento(definicao, respostas, { passagensFeitas: ['imovel_proprio'] });
  assert.equal(a.passagem, null);
  assert.equal(a.objetivoDaVez?.chave, 'renda');
  assert.ok(a.ferramentas.includes('responder'));
  // A resposta que levou ao especialista continua sem qualificar.
  assert.equal(
    calcularAndamento(definicao, { ...respostas, renda: 'ate_4000' }, { passagensFeitas: ['imovel_proprio'] })
      .qualificado,
    false,
  );
});

test('a passagem da conclusão que já aconteceu também não se repete', () => {
  const tudo = { nome: 'Marina', moradia: 'aluguel', renda: 'ate_4000', convite: 'aceitou' };
  const a = calcularAndamento(definicao, tudo, { passagensFeitas: ['confirmar_horario'] });
  assert.equal(a.passagem, null);
  assert.equal(a.objetivoDaVez, null);
  assert.ok(a.ferramentas.includes('responder'));
});

// Etapa 4: com visita marcada, a conversa saiu do roteiro. O agente responde, lembra e cuida do pós-visita.
test('com visita, não há objetivo da vez nem pendências, mesmo com objetivos sem resposta', () => {
  const a = calcularAndamento(definicao, { nome: 'Marina' }, { comVisita: true });
  assert.equal(a.objetivoDaVez, null);
  assert.equal(a.proximo, null);
  assert.deepEqual(a.pendentes, []);
  assert.deepEqual(a.respondidos, [{ chave: 'nome', valor: 'Marina' }]);
});

test('com visita, nenhuma passagem é devida: nem a da resposta, nem a de conclusão', () => {
  assert.equal(calcularAndamento(definicao, { moradia: 'propria' }, { comVisita: true }).passagem, null);
  const tudo = { nome: 'Marina', moradia: 'aluguel', renda: 'ate_4000', convite: 'aceitou' };
  assert.equal(calcularAndamento(definicao, tudo, { comVisita: true }).passagem, null);
});

test('com visita, as ferramentas da definição valem todas, sem esperar objetivo', () => {
  assert.deepEqual(calcularAndamento(definicao, {}, { comVisita: true }).ferramentas, TODAS);
});
