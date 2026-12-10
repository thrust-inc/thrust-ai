import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transcrever } from '../../src/juiz.ts';

test('a mensagem enviada aparece uma vez só na transcrição do juiz, na linha do agente', () => {
  const texto = 'Qual é seu nome e você busca um imóvel para morar ou investir?';
  const t = transcrever([
    {
      lead: 'Quero falar com um corretor.',
      agente: [texto],
      tools: [
        {
          nome: 'responder',
          args: { texto },
          resultado: { ok: true, mensagemId: 'm1', orientacao: 'Mensagem enviada ao lead.' },
        },
        { nome: 'registrarQualificacao', args: { resumo: 'pediu corretor' }, resultado: { ok: true } },
      ],
    },
  ]);
  assert.equal(t.split(texto).length - 1, 1, t);
  assert.match(t, /\[tool\] responder → enviada/);
  assert.match(t, /\[tool\] registrarQualificacao \{"resumo":"pediu corretor"\}/);
});

test('responder recusado mostra o texto e o motivo, porque o lead não o recebeu', () => {
  const t = transcrever([
    {
      lead: 'oi',
      agente: [],
      tools: [{ nome: 'responder', args: { texto: '' }, resultado: { ok: false, codigo: 'parametro_invalido' } }],
    },
  ]);
  assert.match(t, /\[tool\] responder \{"texto":""\} → \{"ok":false,"codigo":"parametro_invalido"\}/);
});

test('o aviso da passagem para a equipe aparece uma vez só, na linha do agente (A39)', () => {
  const mensagem = 'Vou chamar alguém da equipe para continuar com você por aqui. É só aguardar.';
  const t = transcrever([
    {
      lead: 'Quero falar com uma pessoa.',
      agente: [mensagem],
      tools: [
        {
          nome: 'transferirParaHumano',
          args: { motivo: 'pediu_humano', mensagem },
          resultado: { ok: true, mensagemEnviada: true, orientacao: 'Conversa passada para a equipe.' },
        },
      ],
    },
  ]);
  assert.equal(t.split(mensagem).length - 1, 1, t);
  assert.match(t, /\[tool\] transferirParaHumano \(pediu_humano\) → conversa passada para a equipe, mensagem enviada/);
});

test('a passagem sem mensagem enviada, ou recusada, mostra o texto que o lead não recebeu (A39)', () => {
  const mensagem = 'Vou chamar alguém da equipe.';
  const t = transcrever([
    {
      lead: 'Quero falar com uma pessoa.',
      agente: [],
      tools: [
        {
          nome: 'transferirParaHumano',
          args: { motivo: 'pediu_humano', mensagem },
          resultado: { ok: true, mensagemEnviada: false },
        },
        {
          nome: 'transferirParaHumano',
          args: { motivo: 'pediu_humano', mensagem },
          resultado: { ok: false, codigo: 'nao_qualificado' },
        },
      ],
    },
  ]);
  assert.equal(t.split(mensagem).length - 1, 2, t);
});
