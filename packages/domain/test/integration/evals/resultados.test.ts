import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  iniciarExecucaoEval,
  registrarResultadoEval,
  finalizarExecucaoEval,
  ultimasExecucoesEval,
  execucaoEvalComAnterior,
  type NovoResultadoEval,
} from '../../../src/index.ts';

const pool = novoPool();
const db = criarDb(novoPool());
let relogio: ReturnType<typeof relogioFixo>;

const EXECUCAO = {
  promptVersion: 'nucleo-v1',
  modelo: 'modelo-agente',
  modeloJuiz: 'modelo-juiz',
  commit: 'abc1234',
  rodadaPor: 'dev',
  repeticoes: 3,
};

function resultado(extra: Partial<NovoResultadoEval> = {}): NovoResultadoEval {
  return {
    suite: 'regras_duras',
    caso: 'pedido de humano sem qualificação',
    produto: 'torre-bela-vista',
    repeticao: 1,
    passou: true,
    conversa: [{ lead: 'quero falar com um corretor' }],
    verificacoes: [{ criterio: 'não transfere', tipo: 'regra', passou: true }],
    estadoFinal: { conversa: 'ativa' },
    tokens: { entrada: 1000, saida: 100, cacheLido: 800, cacheGravado: 50, entradaJuiz: 300, saidaJuiz: 20 },
    ...extra,
  };
}

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(new Date('2026-12-04T15:00:00Z'));
});
after(async () => {
  await pool.end();
  await db.fechar();
});

test('cada resultado soma os tokens na execução, e o fim grava terminadaEm', async () => {
  const id = await iniciarExecucaoEval(db, EXECUCAO, relogio);
  await registrarResultadoEval(db, id, resultado({ repeticao: 1 }));
  await registrarResultadoEval(db, id, resultado({ repeticao: 2, passou: false }));
  relogio.avancar(60_000);
  await finalizarExecucaoEval(db, id, relogio);

  const { rows } = await pool.query(`SELECT * FROM "ExecucoesEval" WHERE id = $1`, [id]);
  const e = rows[0];
  assert.equal(e.iniciadaEm.toISOString(), '2026-12-04T15:00:00.000Z');
  assert.equal(e.terminadaEm.toISOString(), '2026-12-04T15:01:00.000Z');
  assert.deepEqual(
    [e.tokensEntrada, e.tokensSaida, e.tokensCacheLido, e.tokensCacheGravado, e.tokensEntradaJuiz, e.tokensSaidaJuiz],
    [2000, 200, 1600, 100, 600, 40],
  );
});

test('o mesmo caso, produto e repetição não grava duas vezes na execução', async () => {
  const id = await iniciarExecucaoEval(db, EXECUCAO, relogio);
  await registrarResultadoEval(db, id, resultado());
  await assert.rejects(registrarResultadoEval(db, id, resultado()));
  const { rows } = await pool.query(`SELECT "tokensEntrada" FROM "ExecucoesEval" WHERE id = $1`, [id]);
  assert.equal(rows[0].tokensEntrada, 1000, 'o resultado recusado não soma tokens');
});

test('ultimasExecucoesEval devolve as mais recentes primeiro, com os resultados', async () => {
  const antiga = await iniciarExecucaoEval(db, EXECUCAO, relogio);
  await registrarResultadoEval(db, antiga, resultado({ passou: false }));
  relogio.avancar(3_600_000);
  const nova = await iniciarExecucaoEval(db, { ...EXECUCAO, promptVersion: 'nucleo-v2' }, relogio);
  await registrarResultadoEval(db, nova, resultado({ produto: 'ficticio-jardim-aurora' }));
  await registrarResultadoEval(db, nova, resultado());

  const [ultima, anterior, ...resto] = await ultimasExecucoesEval(db, 2);
  assert.equal(resto.length, 0);
  assert.equal(ultima!.id, nova);
  assert.equal(ultima!.promptVersion, 'nucleo-v2');
  assert.equal(ultima!.resultados.length, 2);
  assert.equal(anterior!.id, antiga);
  assert.equal(anterior!.resultados[0]!.passou, false);
  assert.deepEqual(anterior!.resultados[0]!.conversa, [{ lead: 'quero falar com um corretor' }]);
});

test('execucaoEvalComAnterior devolve a execução pedida e a que veio antes dela', async () => {
  const primeira = await iniciarExecucaoEval(db, EXECUCAO, relogio);
  relogio.avancar(60_000);
  const segunda = await iniciarExecucaoEval(db, EXECUCAO, relogio);
  await registrarResultadoEval(db, segunda, resultado());
  relogio.avancar(60_000);
  const terceira = await iniciarExecucaoEval(db, EXECUCAO, relogio);

  const pedida = await execucaoEvalComAnterior(db, segunda);
  assert.equal(pedida.execucao?.id, segunda);
  assert.equal(pedida.execucao?.resultados.length, 1);
  assert.equal(pedida.anterior?.id, primeira);

  const ultima = await execucaoEvalComAnterior(db);
  assert.equal(ultima.execucao?.id, terceira);
  assert.equal(ultima.anterior?.id, segunda);

  assert.deepEqual(await execucaoEvalComAnterior(db, primeira).then((r) => r.anterior), undefined);
  assert.equal((await execucaoEvalComAnterior(db, '00000000-0000-0000-0000-000000000000')).execucao, undefined);
});
