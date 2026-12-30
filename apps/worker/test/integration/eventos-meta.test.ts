// Task enviarEventoMeta: o evento gravado em EventosMeta sai para a Conversions API (A42).
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../../packages/domain/test/integration/banco.ts';
import { criarBase } from '../../../../packages/domain/test/integration/fixtures.ts';
import { criarDb, relogioFixo, type EnvioEventosMeta } from '@thrust/domain';
import { criarCanalSimulador } from '@thrust/channel';
import { criarTasks } from '../../src/tasks/index.ts';
import { helpersFalsos } from './apoio.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-11-30T15:00:00Z'));
let eventoId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  const base = await criarBase(pool);
  await pool.query(`UPDATE "WaAccounts" SET "datasetId" = 'dataset-1'`);
  const { rows } = await pool.query(
    `WITH a AS (INSERT INTO "AnunciosMeta" (id, "sourceId", "updatedAt") VALUES (gen_random_uuid(), 'ad-1', now()) RETURNING id),
          t AS (INSERT INTO "AtribuicoesAnuncio" (id, "conversaId", "anuncioId", "sourceId", "ctwaClid", "dataReferral", "updatedAt")
                SELECT gen_random_uuid(), $1, a.id, 'ad-1', 'clid-1', now(), now() FROM a RETURNING id)
     INSERT INTO "EventosMeta" (id, "conversaId", "atribuicaoId", "eventName", "eventId", "eventTime", "updatedAt")
     SELECT gen_random_uuid(), $1, t.id, 'QualifiedLead', 'e-1', $2, now() FROM t RETURNING id`,
    [base.conversaId, relogio.agora()],
  );
  eventoId = rows[0].id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const tasks = (eventosMeta?: EnvioEventosMeta) =>
  criarTasks({
    db,
    relogio,
    canal: criarCanalSimulador(),
    modelo: {} as never,
    modelos: new Map(),
    workerId: 'A',
    eventosMeta,
  });
const status = async () => (await pool.query(`SELECT status FROM "EventosMeta"`)).rows[0].status;

test('o evento pendente é enviado e fica como enviado', async () => {
  const enviados: string[] = [];
  const meta: EnvioEventosMeta = {
    enviar: async (e) => {
      enviados.push(e.eventName);
      return { status: 'enviado', resposta: { events_received: 1 } };
    },
  };
  await tasks(meta).enviarEventoMeta!({ eventoId }, helpersFalsos());
  assert.deepEqual(enviados, ['QualifiedLead']);
  assert.equal(await status(), 'enviado');
});

test('sem o canal real, o worker não envia e o evento fica nao_enviavel', async () => {
  await tasks().enviarEventoMeta!({ eventoId }, helpersFalsos());
  assert.equal(await status(), 'nao_enviavel');
});

test('falha passageira faz a task falhar, para a fila tentar de novo', async () => {
  const meta: EnvioEventosMeta = { enviar: async () => ({ status: 'passageiro', resposta: null }) };
  await assert.rejects(async () => tasks(meta).enviarEventoMeta!({ eventoId }, helpersFalsos()), /falha passageira/);
  assert.equal(await status(), 'pendente');
});
