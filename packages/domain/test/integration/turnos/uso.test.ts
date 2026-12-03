import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead, turnsDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  somarUsoTurno,
  finalizarTurno,
  devolverTurno,
  executarManutencao,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const USO = {
  tokensEntrada: 1000,
  tokensSaida: 200,
  tokensCacheLido: 800,
  tokensCacheGravado: 150,
  modelo: 'modelo-falso',
  promptVersion: 'v1',
};
const tokens = (t: {
  tokensEntrada: number;
  tokensSaida: number;
  tokensCacheLido: number;
  tokensCacheGravado: number;
}) => [t.tokensEntrada, t.tokensSaida, t.tokensCacheLido, t.tokensCacheGravado];
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function pegar(workerId: string): Promise<TurnoEmCurso> {
  const turno = await pegarTurnPendente(db, { conversaId, workerId, relogio });
  assert.ok(turno);
  return { turnId: turno.id, workerId };
}

test('os tokens de cada ida ao modelo são somados ao Turn', async () => {
  const a = await pegar('A');
  await somarUsoTurno(db, a.turnId, USO);
  await somarUsoTurno(db, a.turnId, {
    ...USO,
    tokensEntrada: 300,
    tokensSaida: 50,
    tokensCacheLido: 0,
    tokensCacheGravado: 30,
  });
  const [turn] = await turnsDa(pool, conversaId);
  assert.deepEqual(tokens(turn), [1300, 250, 800, 180], 'cada tipo de token somado em separado');
  assert.equal(turn.modelo, 'modelo-falso');
  assert.equal(turn.promptVersion, 'v1');
});

test('o fim do turno não apaga os tokens, nem quando termina falhou pelo prazo', async () => {
  const a = await pegar('A');
  await somarUsoTurno(db, a.turnId, USO);
  assert.equal(await finalizarTurno(db, a, { status: 'falhou', lastError: 'prazo do turno' }, relogio), true);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'falhou');
  assert.deepEqual(tokens(turn), [1000, 200, 800, 150]);
});

test('o Turn que volta para a fila soma os tokens de todas as tentativas', async () => {
  const a = await pegar('A');
  await somarUsoTurno(db, a.turnId, USO);
  await devolverTurno(db, a, relogio); // deploy
  const b = await pegar('B');
  await somarUsoTurno(db, b.turnId, USO);
  relogio.avancar(91_000);
  await executarManutencao(db, relogio); // lease vencida
  const c = await pegar('C');
  await somarUsoTurno(db, a.turnId, USO); // o worker B, atrasado, ainda soma os tokens que gastou
  await somarUsoTurno(db, c.turnId, USO);
  await finalizarTurno(db, c, { status: 'ok' }, relogio);

  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'ok');
  assert.deepEqual(tokens(turn), [4000, 800, 3200, 600]);
});

test('somar os tokens não mexe em updatedAt, que ordena os turnos terminados', async () => {
  const a = await pegar('A');
  await finalizarTurno(db, a, { status: 'ok' }, relogio);
  const antes = (await turnsDa(pool, conversaId))[0].updatedAt;
  relogio.avancar(10_000);
  await somarUsoTurno(db, a.turnId, USO);
  assert.deepEqual((await turnsDa(pool, conversaId))[0].updatedAt, antes);
});
