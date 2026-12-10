// Envio dos eventos à Conversions API (A42, A43): o que sai, o que fica nao_enviavel e o que a
// resposta da Meta faz com a linha de EventosMeta.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import { jobsDa } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  registrarEventoMeta,
  enviarEventoMeta,
  type EnvioEventosMeta,
  type EventoMetaParaEnvio,
  type ResultadoEnvioEventoMeta,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let base: Awaited<ReturnType<typeof criarBase>>;
/** O evento offline gravado junto com o último de mensagens. */
let ultimoOffline: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
  relogio = relogioFixo(T0);
  await pool.query(`UPDATE "WaAccounts" SET "datasetId" = 'dataset-1'`);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const tx = <T>(fn: (t: Parameters<Parameters<ReturnType<typeof db.cliente>['$transaction']>[0]>[0]) => Promise<T>) =>
  db.cliente(CTX_AGENTE).$transaction(fn);

async function gravar(
  ctwaClid: string | null = 'clid-1',
  momento: 'primeira_mensagem' | 'qualificacao' = 'qualificacao',
) {
  const { rows } = await pool.query(
    `WITH a AS (INSERT INTO "AnunciosMeta" (id, "sourceId", "updatedAt") VALUES (gen_random_uuid(), gen_random_uuid()::text, now()) RETURNING id, "sourceId")
     INSERT INTO "AtribuicoesAnuncio" (id, "conversaId", "anuncioId", "sourceId", "ctwaClid", "dataReferral", "updatedAt")
     SELECT gen_random_uuid(), $1, a.id, a."sourceId", $2, now(), now() FROM a RETURNING id`,
    [base.conversaId, ctwaClid],
  );
  await pool.query(`UPDATE "Conversas" SET "atribuicaoAtivaId" = $2 WHERE id = $1`, [base.conversaId, rows[0].id]);
  await tx((t) => registrarEventoMeta(t, base.conversaId, momento, relogio));
  const { rows: gravados } = await pool.query(`SELECT id, destino FROM "EventosMeta" WHERE "atribuicaoId" = $1`, [
    rows[0].id,
  ]);
  ultimoOffline = gravados.find((e) => e.destino === 'offline')!.id as string;
  return gravados.find((e) => e.destino === 'mensagens')!.id as string;
}
const evento = async (id: string) =>
  (await pool.query(`SELECT "eventName", status, "lastResponse" FROM "EventosMeta" WHERE id = $1`, [id])).rows[0];

function meta(resultado: ResultadoEnvioEventoMeta | (() => ResultadoEnvioEventoMeta)) {
  const enviados: EventoMetaParaEnvio[] = [];
  const envio: EnvioEventosMeta = {
    enviar: async (e) => {
      enviados.push(e);
      return typeof resultado === 'function' ? resultado() : resultado;
    },
  };
  return { envio, enviados };
}
const ACEITO: ResultadoEnvioEventoMeta = { status: 'enviado', resposta: { events_received: 1 } };

test('gravar o evento enfileira o envio, em segundo plano; o evento que não é enviável não enfileira', async () => {
  const eventoId = await gravar('clid-1');
  const payloads = async () => (await jobsDa(pool, 'enviarEventoMeta')).map((j) => j.payload.eventoId);
  assert.deepEqual((await payloads()).sort(), [eventoId, ultimoOffline].sort());
  // Sem ctwa_clid, só o offline é enviável, e só ele entra na fila.
  await gravar(null);
  assert.deepEqual((await payloads()).slice(2), [ultimoOffline]);
});

test('cada momento sai com o nome que a Meta aceita em evento de mensagens', async () => {
  const nomes: string[] = [];
  for (const momento of ['primeira_mensagem', 'qualificacao', 'visita_agendada'] as const) {
    await gravar('clid-1');
    await tx((t) => registrarEventoMeta(t, base.conversaId, momento, relogio));
  }
  for (const r of (
    await pool.query(`SELECT DISTINCT "eventName" FROM "EventosMeta" WHERE destino = 'mensagens' ORDER BY 1`)
  ).rows) {
    nomes.push(r.eventName);
  }
  assert.deepEqual(nomes, ['InitiateCheckout', 'LeadSubmitted', 'QualifiedLead']);
});

test('o evento pendente sai com o nome, a hora, o ctwa_clid, a WABA e o conjunto de dados da conta', async () => {
  const eventoId = await gravar('clid-1');
  const { envio, enviados } = meta(ACEITO);
  relogio.avancar(30_000);
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'enviado' });
  assert.deepEqual(enviados, [
    {
      destino: 'mensagens',
      eventName: 'QualifiedLead',
      eventTime: T0,
      ctwaClid: 'clid-1',
      wabaId: 'waba',
      datasetId: 'dataset-1',
    },
  ]);
  assert.deepEqual(await evento(eventoId), {
    eventName: 'QualifiedLead',
    status: 'enviado',
    lastResponse: { events_received: 1 },
  });
});

test('o evento já enviado não sai de novo', async () => {
  const eventoId = await gravar('clid-1');
  const { envio, enviados } = meta(ACEITO);
  await enviarEventoMeta(db, eventoId, { meta: envio, relogio });
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'ignorado' });
  assert.equal(enviados.length, 1);
});

test('conta sem conjunto de dados, como a do simulador, não envia nada', async () => {
  await pool.query(`UPDATE "WaAccounts" SET "datasetId" = NULL`);
  const eventoId = await gravar('clid-1');
  const { envio, enviados } = meta(ACEITO);
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'nao_enviavel' });
  assert.equal(enviados.length, 0);
  assert.deepEqual(await evento(eventoId), {
    eventName: 'QualifiedLead',
    status: 'nao_enviavel',
    lastResponse: { motivo: 'conta_sem_conjunto_de_dados' },
  });
});

test('sem o envio configurado no worker, o evento fica nao_enviavel', async () => {
  const eventoId = await gravar('clid-1');
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: null, relogio }), { resultado: 'nao_enviavel' });
  assert.equal((await evento(eventoId)).lastResponse.motivo, 'envio_desligado');
});

test('evento com mais de 7 dias não é enviado: a Meta recusaria a requisição (A42)', async () => {
  const eventoId = await gravar('clid-1');
  const { envio, enviados } = meta(ACEITO);
  relogio.avancar(7 * 24 * 3_600_000 - 60_000);
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'nao_enviavel' });
  assert.equal(enviados.length, 0);
  assert.equal((await evento(eventoId)).lastResponse.motivo, 'evento_antigo');
});

test('o lead que pediu para não ser contatado não tem evento enviado', async () => {
  const eventoId = await gravar('clid-1');
  await pool.query(`UPDATE "Conversas" SET "motivoParada" = 'opt_out' WHERE id = $1`, [base.conversaId]);
  const { envio, enviados } = meta(ACEITO);
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'nao_enviavel' });
  assert.equal(enviados.length, 0);
  assert.equal((await evento(eventoId)).lastResponse.motivo, 'opt_out');
});

test('nome que a Meta não aceita em evento de mensagens, como o Purchase antigo, não é enviado', async () => {
  const eventoId = await gravar('clid-1');
  await pool.query(`UPDATE "EventosMeta" SET "eventName" = 'Purchase' WHERE id = $1`, [eventoId]);
  const { envio, enviados } = meta(ACEITO);
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'nao_enviavel' });
  assert.equal(enviados.length, 0);
  assert.equal((await evento(eventoId)).lastResponse.motivo, 'nome_fora_do_funil');
});

test('recusa definitiva da Meta grava o erro com a resposta, sem nova tentativa', async () => {
  const eventoId = await gravar('clid-1');
  const resposta = { error: { code: 100, error_subcode: 2804087 } };
  const { envio } = meta({ status: 'recusado', resposta });
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'erro' });
  assert.deepEqual(await evento(eventoId), { eventName: 'QualifiedLead', status: 'erro', lastResponse: resposta });
});

test('falha passageira lança para a fila tentar de novo, e na última tentativa grava o erro', async () => {
  const eventoId = await gravar('clid-1');
  const { envio } = meta({ status: 'passageiro', resposta: { error: { is_transient: true } } });
  await assert.rejects(enviarEventoMeta(db, eventoId, { meta: envio, relogio }), /falha passageira/);
  assert.equal((await evento(eventoId)).status, 'pendente');
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio, ultimaTentativa: true }), {
    resultado: 'erro',
  });
  assert.equal((await evento(eventoId)).status, 'erro');
});

test('envio sem resposta fica como erro e não é repetido: a Meta não remove evento de mensagens repetido', async () => {
  const eventoId = await gravar('clid-1');
  const { envio } = meta({ status: 'incerto' });
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'erro' });
  assert.deepEqual(await evento(eventoId), {
    eventName: 'QualifiedLead',
    status: 'erro',
    lastResponse: { motivo: 'sem_resposta' },
  });
});

// ---------- Evento offline (A44) ----------

test('o evento offline sai com o nome dele, a hora, o telefone do lead e o conjunto de dados da conta', async () => {
  await gravar(null);
  const { envio, enviados } = meta(ACEITO);
  assert.deepEqual(await enviarEventoMeta(db, ultimoOffline, { meta: envio, relogio, offline: true }), {
    resultado: 'enviado',
  });
  assert.deepEqual(enviados, [
    { destino: 'offline', eventName: 'Lead', eventTime: T0, telefone: '5511999990000', datasetId: 'dataset-1' },
  ]);
  assert.equal((await evento(ultimoOffline)).status, 'enviado');
});

test('com o envio offline desligado, o evento offline não sai, e o de mensagens sai', async () => {
  const eventoId = await gravar('clid-1');
  const { envio, enviados } = meta(ACEITO);
  assert.deepEqual(await enviarEventoMeta(db, ultimoOffline, { meta: envio, relogio }), {
    resultado: 'nao_enviavel',
  });
  assert.equal((await evento(ultimoOffline)).lastResponse.motivo, 'offline_desligado');
  assert.deepEqual(await enviarEventoMeta(db, eventoId, { meta: envio, relogio }), { resultado: 'enviado' });
  assert.deepEqual(
    enviados.map((e) => e.destino),
    ['mensagens'],
  );
});

test('o evento offline respeita o opt-out, o prazo de 7 dias e a conta sem conjunto de dados', async () => {
  const { envio, enviados } = meta(ACEITO);
  const motivoDe = async () => {
    const r = await enviarEventoMeta(db, ultimoOffline, { meta: envio, relogio, offline: true });
    assert.deepEqual(r, { resultado: 'nao_enviavel' });
    return (await evento(ultimoOffline)).lastResponse.motivo;
  };
  await gravar(null);
  await pool.query(`UPDATE "Conversas" SET "motivoParada" = 'opt_out'`);
  assert.equal(await motivoDe(), 'opt_out');
  await pool.query(`UPDATE "Conversas" SET "motivoParada" = NULL`);

  await gravar(null);
  await pool.query(`UPDATE "WaAccounts" SET "datasetId" = NULL`);
  assert.equal(await motivoDe(), 'conta_sem_conjunto_de_dados');
  await pool.query(`UPDATE "WaAccounts" SET "datasetId" = 'dataset-1'`);

  await gravar(null);
  relogio.avancar(7 * 24 * 3_600_000);
  assert.equal(await motivoDe(), 'evento_antigo');

  await gravar(null);
  await pool.query(`UPDATE "Leads" SET telefone = NULL, bsuid = 'BR.1'`);
  assert.equal(await motivoDe(), 'sem_telefone');
  assert.equal(enviados.length, 0);
});

test('o nome de mensagens não sai como offline, nem o offline como de mensagens', async () => {
  const eventoId = await gravar('clid-1');
  const { envio, enviados } = meta(ACEITO);
  await pool.query(`UPDATE "EventosMeta" SET "eventName" = 'Schedule' WHERE id = $1`, [eventoId]);
  await pool.query(`UPDATE "EventosMeta" SET "eventName" = 'QualifiedLead' WHERE id = $1`, [ultimoOffline]);
  for (const id of [eventoId, ultimoOffline]) {
    await enviarEventoMeta(db, id, { meta: envio, relogio, offline: true });
    assert.equal((await evento(id)).lastResponse.motivo, 'nome_fora_do_funil');
  }
  assert.equal(enviados.length, 0);
});
