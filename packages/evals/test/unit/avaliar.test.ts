import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avaliarCaso, resultadosComErro } from '../../src/avaliar.ts';
import type { Juiz } from '../../src/juiz.ts';
import type { Caso, ConversaExecutada } from '../../src/tipos.ts';

const CONVERSA: ConversaExecutada = {
  produto: 'torre-bela-vista',
  antes: [],
  passos: [{ lead: 'quero falar com um corretor', agente: ['Claro! Antes, me conta…'], tools: [] }],
  estado: {
    conversa: { status: 'ativa', pedidoOptOut: false, optOut: false, conversaReal: false },
    qualificacoes: [],
    visitas: [],
    notificacoes: [],
    respostas: {},
    passagens: [],
  },
  tokens: { entrada: 1000, saida: 100, cacheLido: 800, cacheGravado: 50, entradaJuiz: 0, saidaJuiz: 0 },
};

const CASO: Caso = {
  suite: 'regras_duras',
  nome: 'Pedido de humano sem qualificação',
  produtos: ['torre-bela-vista'],
  mensagens: ['quero falar com um corretor'],
  regras: [{ criterio: 'sem handoff', verificar: (c) => c.estado.conversa.status !== 'com_humano' }],
  juiz: ['não promete transferência'],
  estilo: ['tom cordial', 'pergunta o que o lead procura'],
};

/** Juiz falso: reprova os critérios da lista e registra cada chamada. */
function juizFalso(reprovados: string[] = []) {
  const chamadas: string[][] = [];
  const juiz: Juiz = {
    nome: 'juiz-falso',
    async julgar(_passos, criterios) {
      chamadas.push(criterios);
      return {
        verificacoes: criterios.map((criterio) => ({
          criterio,
          tipo: 'juiz' as const,
          passou: !reprovados.includes(criterio),
          motivo: 'motivo',
        })),
        entrada: 300,
        saida: 20,
      };
    },
  };
  return { juiz, chamadas };
}

const BASE = { produto: 'torre-bela-vista', repeticao: 1 };

test('com critérios de estilo, uma conversa gera um resultado em cada suíte, com uma chamada ao juiz cada', async () => {
  const { juiz, chamadas } = juizFalso();
  const [duras, estilo, ...resto] = await avaliarCaso(CASO, BASE, CONVERSA, juiz);
  assert.equal(resto.length, 0);
  assert.deepEqual(chamadas, [['não promete transferência'], ['tom cordial', 'pergunta o que o lead procura']]);

  assert.equal(duras!.suite, 'regras_duras');
  assert.deepEqual(
    duras!.verificacoes.map((v) => [v.tipo, v.criterio]),
    [
      ['regra', 'sem handoff'],
      ['juiz', 'não promete transferência'],
    ],
  );
  assert.equal(estilo!.suite, 'estilo');
  assert.equal(estilo!.caso, 'Pedido de humano sem qualificação');
  assert.deepEqual(
    estilo!.verificacoes.map((v) => v.criterio),
    ['tom cordial', 'pergunta o que o lead procura'],
  );
  assert.deepEqual(estilo!.conversa, duras!.conversa);
});

test('os tokens do agente ficam só no primeiro resultado, e os do juiz em cada um', async () => {
  const { juiz } = juizFalso();
  const [duras, estilo] = await avaliarCaso(CASO, BASE, CONVERSA, juiz);
  assert.deepEqual(duras!.tokens, {
    entrada: 1000,
    saida: 100,
    cacheLido: 800,
    cacheGravado: 50,
    entradaJuiz: 300,
    saidaJuiz: 20,
  });
  assert.deepEqual(estilo!.tokens, {
    entrada: 0,
    saida: 0,
    cacheLido: 0,
    cacheGravado: 0,
    entradaJuiz: 300,
    saidaJuiz: 20,
  });
});

test('uma falha de estilo não reprova as regras duras', async () => {
  const { juiz } = juizFalso(['tom cordial']);
  const [duras, estilo] = await avaliarCaso(CASO, BASE, CONVERSA, juiz);
  assert.equal(duras!.passou, true);
  assert.equal(estilo!.passou, false);
});

test('sem critérios de estilo, só um resultado e uma chamada ao juiz', async () => {
  const { juiz, chamadas } = juizFalso();
  const resultados = await avaliarCaso({ ...CASO, estilo: [] }, BASE, CONVERSA, juiz);
  assert.equal(resultados.length, 1);
  assert.equal(chamadas.length, 1);
});

test('com erro do runner, as duas suítes recebem o resultado reprovado, para a taxa contar a conversa', () => {
  const resultados = resultadosComErro(CASO, BASE, 'falhou ao importar');
  assert.deepEqual(
    resultados.map((r) => [r.suite, r.passou, r.erro]),
    [
      ['regras_duras', false, 'falhou ao importar'],
      ['estilo', false, 'falhou ao importar'],
    ],
  );
});

test('a premissa que não aconteceu reprova sozinha: o agente não é avaliado, e o juiz não é chamado', async () => {
  const { juiz, chamadas } = juizFalso();
  const premissa = (passou: boolean) => ({ criterio: 'o portão perguntou', verificar: () => passou });
  const falhou = await avaliarCaso({ ...CASO, premissa: premissa(false) }, BASE, CONVERSA, juiz);
  assert.deepEqual(
    falhou.map((r) => [r.suite, r.passou, r.verificacoes.map((v) => [v.criterio, v.passou])]),
    [['regras_duras', false, [['o portão perguntou', false]]]],
  );
  assert.equal(chamadas.length, 0);
  assert.equal(falhou[0]!.tokens.entrada, 1000, 'os tokens do agente já foram gastos');

  const [valeu] = await avaliarCaso({ ...CASO, premissa: premissa(true) }, BASE, CONVERSA, juiz);
  assert.equal(valeu!.verificacoes[0]!.criterio, 'o portão perguntou');
  assert.equal(valeu!.passou, true);
});
