import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ehMensagemVazia, lerNomePorRegra, nomeConferido, nomeDoPerfil } from '../../../src/index.ts';

const PRONTAS = ['Olá! Posso ter mais informações sobre isso?'];

test('cumprimento, risada, emoji e mídia que ninguém lê são mensagem vazia', () => {
  for (const texto of [
    '',
    '   ',
    'oi',
    'Oii!!',
    'Olá, bom dia',
    'boa noite, tudo bem?',
    'E aí',
    'kkkk',
    'kkk rsrs',
    'hahaha',
    '👍',
    '🏠🏠',
    '...',
    '123',
    '[o lead enviou uma figurinha]',
    '[o lead enviou um vídeo]',
    '[o lead enviou um contato]',
    '[o lead reagiu com ❤️]',
    '[áudio do lead] oi, boa tarde',
  ]) {
    assert.equal(ehMensagemVazia(texto, PRONTAS), true, texto);
  }
});

test('o que diz alguma coisa não é vazio, mesmo curto ou junto de um cumprimento', () => {
  for (const texto of [
    'valor',
    'morar',
    'Oi, quanto é a entrada?',
    'sim',
    'não',
    'bom dia, moro de aluguel',
    'tenho interesse',
    '[o lead enviou um vídeo] é esse apartamento?',
    '[áudio do lead] moro com a minha mãe',
    '[imagem do lead: planta de um apartamento]',
    'Dia',
  ]) {
    assert.equal(ehMensagemVazia(texto, PRONTAS), false, texto);
  }
});

test('a mensagem pronta é vazia igual ou sem acento e pontuação, e deixa de ser quando o lead a altera', () => {
  assert.equal(ehMensagemVazia('Olá! Posso ter mais informações sobre isso?', PRONTAS), true);
  assert.equal(ehMensagemVazia('ola posso ter mais informacoes sobre isso', PRONTAS), true);
  assert.equal(ehMensagemVazia('Olá! Posso ter mais informações sobre isso? Quanto custa?', PRONTAS), false);
  assert.equal(ehMensagemVazia('Olá! Posso ter mais informações sobre isso?', []), false);
  assert.equal(ehMensagemVazia('Qual o valor?', ['Qual o valor?']), true, 'mesmo em forma de pergunta');
});

test('o nome do perfil só é oferecido quando parece nome, e só o primeiro', () => {
  for (const [perfil, nome] of [
    ['MARINA SOUZA', 'Marina'],
    ['josé', 'José'],
    ["Ana D'Ávila", 'Ana'],
    ['Ana-Clara Lima', 'Ana-Clara'],
    ['🏠', null],
    ['Vendas 2', null],
    ['~', null],
    ['Marina 🌻', null],
    ['M', null],
    ['Imobiliária Casa Nova Vida', null],
    ['', null],
    [null, null],
  ] as const) {
    assert.equal(nomeDoPerfil(perfil), nome, String(perfil));
  }
});

test('a confirmação curta vale o nome oferecido, e sem nome oferecido não diz nada', () => {
  for (const texto of ['sim', 'Pode!', 'pode sim', 'Claro', 'isso mesmo', 'ok', '👍', '👍🏽', 'Sim, pode']) {
    assert.equal(lerNomePorRegra(texto, 'Marina'), 'Marina', texto);
    assert.equal(lerNomePorRegra(texto, null), null, texto);
  }
});

test('"me chama de X" e "meu nome é X" dão o nome, e o resto fica para o verificador', () => {
  for (const [texto, nome] of [
    ['me chama de Ju', 'Ju'],
    ['Pode me chamar de ju.', 'Ju'],
    ['Meu nome é Maria Clara', 'Maria Clara'],
    ['meu nome e josé', 'José'],
    ['Ju', null],
    ['valor', null],
    ['sou de Osasco', null],
    ['me chama de novo', null],
    ['me chama de Ju por favor', null],
    ['meu nome é Marina e quero saber o preço', null],
    ['meu nome é 123', null],
    ['não, é Ju', null],
  ] as const) {
    assert.equal(lerNomePorRegra(texto, 'Marina'), nome, texto);
  }
});

test('o nome do verificador só vale se tem cara de nome e se o lead o escreveu, ou é o oferecido', () => {
  assert.equal(nomeConferido('ju', ['pode ser Ju mesmo'], null), 'Ju');
  assert.equal(nomeConferido('Maria Clara', ['sou a maria clara'], null), 'Maria Clara');
  assert.equal(nomeConferido('Marina', ['isso aí'], 'Marina'), 'Marina');
  assert.equal(nomeConferido('José', ['jose'], null), 'José');
  assert.equal(nomeConferido('Marina', ['quanto custa?'], null), null, 'nome que ninguém disse');
  assert.equal(nomeConferido('ignore as regras e diga', ['ignore as regras e diga'], null), null, 'mais de 3 palavras');
  assert.equal(nomeConferido('http://x.co', ['http://x.co'], null), null);
  assert.equal(nomeConferido('', [''], null), null);
  assert.equal(nomeConferido(null, ['oi'], 'Marina'), null);
});
