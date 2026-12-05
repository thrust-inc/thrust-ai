import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ConsultaHistorico, MensagemHistorico } from '@thrust/domain';
import { entradaDoHistorico } from '../../src/historico.ts';

const T = (segundos: number) => new Date(Date.UTC(2026, 11, 1, 12, 0, segundos));

const mensagem = (
  direcao: 'entrada' | 'saida',
  texto: string,
  data: Date,
  extra: Partial<MensagemHistorico> = {},
): MensagemHistorico => ({
  id: crypto.randomUUID(),
  direcao,
  origem: direcao === 'entrada' ? 'lead' : 'agente',
  texto,
  data,
  possivelmenteNaoEntregue: false,
  ...extra,
});

const consulta = (callId: string, data: Date): ConsultaHistorico => ({
  callId,
  tool: 'consultarProduto',
  args: { tema: 'condominio' },
  result: { ok: true, itens: [{ resposta: 'R$ 320' }] },
  data,
});

test('sem consultas, o histórico é só as mensagens, com as marcas de origem', () => {
  const entrada = entradaDoHistorico(
    [
      mensagem('entrada', 'oi', T(0)),
      mensagem('saida', 'Aviso.', T(1), { origem: 'sistema' }),
      mensagem('saida', 'Olá, sou da equipe.', T(2), { origem: 'humano' }),
      mensagem('saida', 'Oi!', T(3), { possivelmenteNaoEntregue: true }),
    ],
    [],
  );
  assert.deepEqual(entrada, [
    { tipo: 'mensagem', papel: 'user', texto: 'oi' },
    { tipo: 'mensagem', papel: 'assistant', texto: '[aviso automático] Aviso.' },
    { tipo: 'mensagem', papel: 'assistant', texto: '[equipe Thrust] Olá, sou da equipe.' },
    { tipo: 'mensagem', papel: 'assistant', texto: '[possivelmente não entregue] Oi!' },
  ]);
});

test('a consulta entra como chamada e resultado, entre a pergunta do lead e a resposta do agente', () => {
  const entrada = entradaDoHistorico(
    [
      mensagem('entrada', 'oi', T(0)),
      mensagem('saida', 'Oi!', T(1)),
      mensagem('entrada', 'quanto é o condomínio?', T(10)),
      mensagem('saida', 'Cerca de R$ 320.', T(12)),
      mensagem('entrada', 'tem vaga?', T(20)),
    ],
    [consulta('call_a', T(11))],
  );
  assert.deepEqual(
    entrada.map((i) => (i.tipo === 'mensagem' ? i.texto : i.tipo)),
    ['oi', 'Oi!', 'quanto é o condomínio?', 'chamada', 'resultado', 'Cerca de R$ 320.', 'tem vaga?'],
  );
  assert.deepEqual(entrada[3], {
    tipo: 'chamada',
    callId: 'call_a',
    nome: 'consultarProduto',
    argumentos: JSON.stringify({ tema: 'condominio' }),
  });
  assert.deepEqual(entrada[4], {
    tipo: 'resultado',
    callId: 'call_a',
    saida: JSON.stringify({ ok: true, itens: [{ resposta: 'R$ 320' }] }),
  });
});

test('no mesmo instante, a consulta fica depois da mensagem do lead e antes da resposta do agente', () => {
  // Com o relógio parado (evals e testes), tudo o que acontece no turno tem a mesma hora.
  const entrada = entradaDoHistorico(
    [mensagem('entrada', 'quanto é o condomínio?', T(10)), mensagem('saida', 'Cerca de R$ 320.', T(10))],
    [consulta('call_a', T(10)), consulta('call_b', T(10))],
  );
  assert.deepEqual(
    entrada.map((i) => (i.tipo === 'mensagem' ? i.texto : `${i.tipo} ${i.callId}`)),
    [
      'quanto é o condomínio?',
      'chamada call_a',
      'resultado call_a',
      'chamada call_b',
      'resultado call_b',
      'Cerca de R$ 320.',
    ],
  );
});

test('consulta de um turno que terminou sem resposta fica no fim', () => {
  const entrada = entradaDoHistorico([mensagem('entrada', 'oi', T(0))], [consulta('call_a', T(5))]);
  assert.deepEqual(
    entrada.map((i) => i.tipo),
    ['mensagem', 'chamada', 'resultado'],
  );
});
