import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  registrarEventoMeta,
  concederAcesso,
  notificarEquipe,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
let base: Awaited<ReturnType<typeof criarBase>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const tx = <T>(fn: (t: Parameters<Parameters<ReturnType<typeof db.cliente>['$transaction']>[0]>[0]) => Promise<T>) =>
  db.cliente(CTX_AGENTE).$transaction(fn);

async function atribuir(ctwaClid: string | null) {
  const { rows } = await pool.query(
    `WITH a AS (INSERT INTO "AnunciosMeta" (id, "sourceId", "updatedAt") VALUES (gen_random_uuid(), gen_random_uuid()::text, now()) RETURNING id, "sourceId")
     INSERT INTO "AtribuicoesAnuncio" (id, "conversaId", "anuncioId", "sourceId", "ctwaClid", "dataReferral", "updatedAt")
     SELECT gen_random_uuid(), $1, a.id, a."sourceId", $2, now(), now() FROM a RETURNING id`,
    [base.conversaId, ctwaClid],
  );
  await pool.query(`UPDATE "Conversas" SET "atribuicaoAtivaId" = $2 WHERE id = $1`, [base.conversaId, rows[0].id]);
  return rows[0].id as string;
}
const eventos = async () =>
  (
    await pool.query(
      `SELECT "atribuicaoId", "eventName", "eventId", status FROM "EventosMeta" WHERE destino = 'mensagens' ORDER BY "createdAt"`,
    )
  ).rows;

test('um evento por atribuição e tipo: o segundo não é gravado', async () => {
  const atribuicaoId = await atribuir('clid-1');
  assert.equal(await tx((t) => registrarEventoMeta(t, base.conversaId, 'qualificacao', relogio)), true);
  assert.equal(await tx((t) => registrarEventoMeta(t, base.conversaId, 'qualificacao', relogio)), false);
  assert.equal(await tx((t) => registrarEventoMeta(t, base.conversaId, 'visita_agendada', relogio)), true);
  assert.deepEqual(await eventos(), [
    { atribuicaoId, eventName: 'QualifiedLead', eventId: `${atribuicaoId}:QualifiedLead`, status: 'pendente' },
    { atribuicaoId, eventName: 'InitiateCheckout', eventId: `${atribuicaoId}:InitiateCheckout`, status: 'pendente' },
  ]);
});

test('cada momento grava também o evento offline, com o nome dele; sem telefone, ele não é enviável (A44)', async () => {
  const offline = async () =>
    (
      await pool.query(
        `SELECT "eventName", "eventId", status FROM "EventosMeta" WHERE destino = 'offline' ORDER BY "eventName"`,
      )
    ).rows;
  const atribuicaoId = await atribuir(null);
  for (const momento of ['primeira_mensagem', 'qualificacao', 'visita_agendada'] as const) {
    await tx((t) => registrarEventoMeta(t, base.conversaId, momento, relogio));
  }
  // O offline identifica o lead pelo telefone: não depende do ctwa_clid.
  assert.deepEqual(await offline(), [
    { eventName: 'Lead', eventId: `${atribuicaoId}:offline:Lead`, status: 'pendente' },
    { eventName: 'Schedule', eventId: `${atribuicaoId}:offline:Schedule`, status: 'pendente' },
    { eventName: 'ViewContent', eventId: `${atribuicaoId}:offline:ViewContent`, status: 'pendente' },
  ]);

  await pool.query(`UPDATE "Leads" SET telefone = NULL, bsuid = 'BR.1'`);
  await atribuir(null);
  await tx((t) => registrarEventoMeta(t, base.conversaId, 'qualificacao', relogio));
  assert.deepEqual(
    (await offline()).map((e) => e.status),
    ['pendente', 'nao_enviavel', 'pendente', 'pendente'],
  );
});

test('uma atribuição nova gera eventos novos', async () => {
  await atribuir('clid-1');
  await tx((t) => registrarEventoMeta(t, base.conversaId, 'qualificacao', relogio));
  await atribuir('clid-2');
  assert.equal(await tx((t) => registrarEventoMeta(t, base.conversaId, 'qualificacao', relogio)), true);
  assert.equal((await eventos()).length, 2);
});

test('atribuição sem ctwa_clid fica nao_enviavel; conversa sem atribuição não gera evento', async () => {
  assert.equal(await tx((t) => registrarEventoMeta(t, base.conversaId, 'qualificacao', relogio)), false);
  assert.equal((await eventos()).length, 0);
  await atribuir(null);
  await tx((t) => registrarEventoMeta(t, base.conversaId, 'qualificacao', relogio));
  assert.equal((await eventos())[0].status, 'nao_enviavel');
});

test('o acesso do tenant ao lead é gravado uma vez por motivo e produto', async () => {
  for (let i = 0; i < 2; i++) {
    await tx((t) =>
      concederAcesso(t, { leadId: base.leadId, produtoId: base.produtoId, motivo: 'qualificado' }, relogio),
    );
  }
  await tx((t) => concederAcesso(t, { leadId: base.leadId, produtoId: base.produtoId, motivo: 'agendou' }, relogio));
  const { rows } = await pool.query(`SELECT "tenantId", motivo FROM "AcessosLead" ORDER BY "createdAt", motivo`);
  assert.deepEqual(rows.map((r) => [r.tenantId, r.motivo]).sort(), [
    [base.tenantId, 'agendou'],
    [base.tenantId, 'qualificado'],
  ]);
});

test('o aviso à equipe vai para o tenant da Thrust, criado se ainda não existe', async () => {
  for (let i = 0; i < 2; i++) {
    await tx((t) =>
      notificarEquipe(
        t,
        { conversaId: base.conversaId, tipo: 'handoff', payload: { motivo: 'pediu_humano' } },
        relogio,
      ),
    );
  }
  const { rows } = await pool.query(
    `SELECT n.tipo, n.payload, t.tipo AS "tipoTenant" FROM "Notificacoes" n JOIN "Tenants" t ON t.id = n."tenantId"`,
  );
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { tipo: 'handoff', payload: { motivo: 'pediu_humano' }, tipoTenant: 'plataforma' });
  const plataforma = await pool.query(`SELECT count(*)::int AS n FROM "Tenants" WHERE tipo = 'plataforma'`);
  assert.equal(plataforma.rows[0].n, 1);
});
