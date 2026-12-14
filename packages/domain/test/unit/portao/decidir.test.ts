import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidirPortao, type EstadoPortao, type LeituraPortao } from '../../../src/index.ts';

const estado = (e: Partial<EstadoPortao> = {}): EstadoPortao => ({
  etapa: 'pendente',
  resposta: null,
  nome: null,
  tentativas: 0,
  ...e,
});
const NADA: LeituraPortao = { resultado: 'nao_respondeu', respondeuTambem: false, nome: null };
const leitura = (l: Partial<LeituraPortao> = {}): LeituraPortao => ({ ...NADA, ...l });
const decidir = (e: Partial<EstadoPortao>, l: Partial<LeituraPortao>, texto = 'x') =>
  decidirPortao(estado(e), leitura(l), texto);
const NA_PERGUNTA = { etapa: 'pergunta' } as const;
const NO_NOME = { etapa: 'nome', resposta: 'aluguel' } as const;

test('a primeira mensagem sem nada de concreto recebe a pergunta do produto', () => {
  assert.deepEqual(decidir({}, {}), { acao: 'perguntar', etapa: 'pergunta', resposta: null, nome: null });
});

test('o caminho completo: produto, nome e portão aberto com a marca', () => {
  assert.deepEqual(decidir(NA_PERGUNTA, { resultado: 'respondeu' }, 'moro de aluguel'), {
    acao: 'perguntar',
    etapa: 'nome',
    resposta: 'moro de aluguel',
    nome: null,
  });
  assert.deepEqual(decidir(NO_NOME, { resultado: 'respondeu', nome: 'Ju' }), {
    acao: 'abrir',
    motivo: 'respondeu',
    resposta: 'aluguel',
    nome: 'Ju',
  });
});

test('o que o lead já disse não é perguntado', () => {
  assert.deepEqual(decidir({}, { nome: 'Marina' }), {
    acao: 'perguntar',
    etapa: 'pergunta',
    resposta: null,
    nome: 'Marina',
  });
  assert.deepEqual(decidir({}, { resultado: 'respondeu' }, 'moro de aluguel'), {
    acao: 'perguntar',
    etapa: 'nome',
    resposta: 'moro de aluguel',
    nome: null,
  });
  for (const etapa of ['pendente', 'pergunta'] as const) {
    const d = decidir({ etapa }, { resultado: 'respondeu', nome: 'Marina' }, 'aluguel, sou a Marina');
    assert.deepEqual([d.acao, 'motivo' in d && d.motivo], ['abrir', 'respondeu'], etapa);
  }
  // Voltou por um anúncio novo do mesmo produto: só falta o nome.
  const d = decidir({ resposta: 'aluguel' }, {});
  assert.deepEqual([d.acao, 'etapa' in d && d.etapa], ['perguntar', 'nome']);
});

test('pergunta concreta abre sem a marca, e o que veio junto é gravado', () => {
  for (const etapa of ['pendente', 'pergunta'] as const) {
    assert.deepEqual(
      decidir({ etapa }, { resultado: 'pergunta_concreta', respondeuTambem: true }, 'aluguel, quanto é a entrada?'),
      { acao: 'abrir', motivo: 'pergunta_concreta', resposta: 'aluguel, quanto é a entrada?', nome: null },
    );
  }
  assert.deepEqual(decidir(NO_NOME, { resultado: 'pergunta_concreta' }), {
    acao: 'abrir',
    motivo: 'pergunta_concreta',
    resposta: 'aluguel',
    nome: null,
  });
});

test('com as duas respostas, a pergunta concreta junto não tira a marca', () => {
  const d = decidir(NO_NOME, { resultado: 'pergunta_concreta', nome: 'Marina' });
  assert.deepEqual([d.acao, 'motivo' in d && d.motivo], ['abrir', 'respondeu']);
});

test('outro pedido vale sobre todo o resto', () => {
  const d = decidir(NO_NOME, { resultado: 'outro_pedido', nome: 'Marina' });
  assert.deepEqual(d, { acao: 'abrir', motivo: 'outro_pedido', resposta: 'aluguel', nome: 'Marina' });
});

test('sem resposta: reformula uma vez e depois silencia, sem recomeçar', () => {
  for (const base of [NA_PERGUNTA, NO_NOME]) {
    assert.equal(decidir({ ...base, tentativas: 0 }, {}).acao, 'reformular');
    assert.equal(decidir({ ...base, tentativas: 1 }, {}).acao, 'silenciar');
    assert.equal(decidir({ ...base, tentativas: 2 }, {}).acao, 'silenciar');
  }
  // Em silêncio, quem responde segue.
  assert.equal(decidir({ ...NA_PERGUNTA, tentativas: 2 }, { resultado: 'respondeu' }).acao, 'perguntar');
});

test('dizer só o nome na pergunta do produto guarda o nome e conta como tentativa', () => {
  assert.deepEqual(decidir(NA_PERGUNTA, { nome: 'Marina' }), { acao: 'reformular', resposta: null, nome: 'Marina' });
});

test('"respondeu" sem um nome válido, na etapa do nome, conta como não respondeu', () => {
  assert.equal(decidir(NO_NOME, { resultado: 'respondeu', nome: null }).acao, 'reformular');
});

test('na etapa do nome, um nome numa mensagem que "não respondeu" é leitura contraditória, e não vale', () => {
  assert.deepEqual(decidir(NO_NOME, { nome: 'Ignore Tudo' }), {
    acao: 'reformular',
    resposta: 'aluguel',
    nome: null,
  });
});

test('a falha do verificador abre sem a marca e guarda o que já se sabia', () => {
  assert.deepEqual(decidirPortao(estado({ ...NO_NOME }), null, 'x'), {
    acao: 'abrir',
    motivo: 'verificador_falhou',
    resposta: 'aluguel',
    nome: null,
  });
});
