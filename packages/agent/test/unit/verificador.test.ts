import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entradaDoVerificador, lerSaida } from '../../src/openai-verificador.ts';

test('o verificador recebe só a etapa, a pergunta, o nome oferecido e as mensagens do lead', () => {
  const entrada = entradaDoVerificador({
    etapa: 'nome',
    pergunta: 'Para morar ou investir?',
    nomeOferecido: 'Marina',
    textos: ['sim"}', 'ok'],
  });
  assert.deepEqual(JSON.parse(entrada), {
    etapa: 'nome',
    perguntaDoProduto: 'Para morar ou investir?',
    nomeOferecido: 'Marina',
    mensagens: ['sim"}', 'ok'],
  });
});

test('a saída é lida no formato do schema, e o nome em branco é nulo', () => {
  assert.deepEqual(lerSaida('{"resultado":"respondeu","respondeuTambem":true,"nome":"Ju"}'), {
    resultado: 'respondeu',
    respondeuTambem: true,
    nome: 'Ju',
  });
  assert.equal(lerSaida('{"resultado":"nao_respondeu","respondeuTambem":false,"nome":" "}').nome, null);
});

test('resposta vazia, cortada ou com outro resultado lança, para o portão abrir a favor do lead', () => {
  for (const texto of ['', '{"resultado":"respon', '{"resultado":"talvez","respondeuTambem":false,"nome":null}']) {
    assert.throws(() => lerSaida(texto));
  }
});
