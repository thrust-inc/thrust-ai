import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatarEspera, situacaoDaConversa } from '../../app/(painel)/atendimento/conversas/situacao.ts';

const AGORA = new Date('2026-12-17T14:00:00Z');
const ha = (min: number) => new Date(AGORA.getTime() - min * 60_000).toISOString();
const conversa = (c: Partial<Parameters<typeof situacaoDaConversa>[0]>) => ({
  status: 'ativa' as const,
  aguardandoResposta: false,
  avisosNaoVistos: 0,
  ultimaAtividade: ha(12),
  ...c,
});

test('a espera sai em minutos, horas ou dias, sem segundos', () => {
  assert.equal(formatarEspera(ha(0.5), AGORA), 'há menos de 1 min');
  assert.equal(formatarEspera(ha(12), AGORA), 'há 12 min');
  assert.equal(formatarEspera(ha(60), AGORA), 'há 1 h');
  assert.equal(formatarEspera(ha(100), AGORA), 'há 1 h 40');
  assert.equal(formatarEspera(ha(26 * 60), AGORA), 'há 1 dia');
  assert.equal(formatarEspera(ha(50 * 60), AGORA), 'há 2 dias');
  // Relógio do navegador atrasado em relação ao do servidor.
  assert.equal(formatarEspera(ha(-3), AGORA), 'há menos de 1 min');
});

test('quem espera a equipe pede atenção e mostra há quanto tempo', () => {
  assert.deepEqual(situacaoDaConversa(conversa({ status: 'com_humano', aguardandoResposta: true }), AGORA), {
    texto: 'Espera resposta há 12 min',
    atencao: true,
  });
});

test('a conversa que chegou à equipe e ninguém abriu pede atenção, mesmo com a última mensagem nossa', () => {
  assert.deepEqual(situacaoDaConversa(conversa({ status: 'com_humano', avisosNaoVistos: 1 }), AGORA), {
    texto: 'Com a equipe',
    atencao: true,
  });
});

test('o resto diz só com quem está, sem pedir atenção', () => {
  assert.deepEqual(situacaoDaConversa(conversa({ status: 'com_humano' }), AGORA), {
    texto: 'Com a equipe',
    atencao: false,
  });
  // O aviso de indicação não tira a conversa do agente.
  assert.deepEqual(situacaoDaConversa(conversa({ avisosNaoVistos: 1 }), AGORA), {
    texto: 'Com o agente',
    atencao: false,
  });
  assert.deepEqual(situacaoDaConversa(conversa({ status: 'encerrada' }), AGORA), {
    texto: 'Encerrada',
    atencao: false,
  });
});
