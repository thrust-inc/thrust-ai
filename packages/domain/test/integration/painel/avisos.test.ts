import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import { avisos, ctxAdmin, inserirAviso, inserirVisita } from './apoio.ts';
import {
  criarDb,
  relogioFixo,
  contarAvisosNaoVistos,
  marcarAvisosVistos,
  ErroSemPermissao,
  type CtxUsuario,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let base: Awaited<ReturnType<typeof criarBase>>;
let ctx: CtxUsuario;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
  relogio = relogioFixo(T0);
  ctx = await ctxAdmin(db, relogio);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function visita() {
  return inserirVisita(pool, { ...base, dataHora: new Date('2026-12-05T13:00:00Z') });
}

test('o contador conta só os avisos não vistos, separados por tipo', async () => {
  const visitaId = await visita();
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'handoff' });
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'visita_nova', visitaId });
  const visto = await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'handoff' });
  await pool.query(`UPDATE "Notificacoes" SET "vistaEm" = now(), "vistaPor" = $2 WHERE id = $1`, [visto, ctx.userId]);

  assert.deepEqual(await contarAvisosNaoVistos(db, ctx), { total: 2, handoffs: 1, visitas: 1, indicacoes: 0 });
});

test('abrir a visita preenche vistaEm e vistaPor do aviso dela, e só dele', async () => {
  const visitaId = await visita();
  // Datas diferentes: a leitura do teste ordena por createdAt, e duas no mesmo milissegundo
  // saíam em ordem aleatória.
  const aviso = { tenantId: ctx.tenantId, conversaId: base.conversaId };
  await inserirAviso(pool, { ...aviso, tipo: 'visita_nova', visitaId, createdAt: T0 });
  await inserirAviso(pool, { ...aviso, tipo: 'handoff', createdAt: new Date(T0.getTime() + 1000) });
  relogio.avancar(60_000);

  assert.equal(await marcarAvisosVistos(db, ctx, { visitaId }, relogio), 1);

  const [daVisita, doHandoff] = await avisos(pool);
  assert.deepEqual(daVisita.vistaEm, relogio.agora());
  assert.equal(daVisita.vistaPor, ctx.userId);
  assert.equal(doHandoff.vistaEm, null);
  assert.equal(doHandoff.vistaPor, null);
  assert.deepEqual(await contarAvisosNaoVistos(db, ctx), { total: 1, handoffs: 1, visitas: 0, indicacoes: 0 });
});

test('abrir a conversa marca os avisos de handoff dela, e não os de visita', async () => {
  const visitaId = await visita();
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'handoff' });
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'visita_nova', visitaId });

  assert.equal(await marcarAvisosVistos(db, ctx, { conversaId: base.conversaId }, relogio), 1);
  assert.deepEqual(await contarAvisosNaoVistos(db, ctx), { total: 1, handoffs: 0, visitas: 1, indicacoes: 0 });
});

test('o contador conta os leads marcados para indicação (A37)', async () => {
  const aviso = { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'indicacao_pendente' as const };
  await inserirAviso(pool, { ...aviso, payload: { motivo: 'pediu_outro_produto', produtoOrigemId: base.produtoId } });
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'handoff' });
  assert.deepEqual(await contarAvisosNaoVistos(db, ctx), { total: 2, handoffs: 1, visitas: 0, indicacoes: 1 });
});

test('abrir a conversa marca também o aviso de indicação pendente dela (A37)', async () => {
  const visitaId = await visita();
  const aviso = { tenantId: ctx.tenantId, conversaId: base.conversaId };
  await inserirAviso(pool, { ...aviso, tipo: 'indicacao_pendente', payload: { motivo: 'produto_nao_serve' } });
  await inserirAviso(pool, { ...aviso, tipo: 'visita_nova', visitaId });

  assert.equal(await marcarAvisosVistos(db, ctx, { conversaId: base.conversaId }, relogio), 1);
  assert.deepEqual(await contarAvisosNaoVistos(db, ctx), { total: 1, handoffs: 0, visitas: 1, indicacoes: 0 });
});

test('aviso já visto não muda de dono nem de hora quando outra pessoa abre', async () => {
  const visitaId = await visita();
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'visita_nova', visitaId });
  await marcarAvisosVistos(db, ctx, { visitaId }, relogio);
  const antes = (await avisos(pool))[0];
  relogio.avancar(60_000);

  assert.equal(await marcarAvisosVistos(db, ctx, { visitaId }, relogio), 0);
  assert.deepEqual((await avisos(pool))[0].vistaEm, antes.vistaEm);
});

test('o tenant vem do ctx: avisos de outro tenant não são contados nem marcados', async () => {
  const visitaId = await visita();
  await inserirAviso(pool, { tenantId: base.tenantId, conversaId: base.conversaId, tipo: 'visita_nova', visitaId });

  assert.deepEqual(await contarAvisosNaoVistos(db, ctx), { total: 0, handoffs: 0, visitas: 0, indicacoes: 0 });
  assert.equal(await marcarAvisosVistos(db, ctx, { visitaId }, relogio), 0);
  assert.equal((await avisos(pool))[0].vistaEm, null);
});

test('sem a permissão alertas.ver, contar e marcar são recusados', async () => {
  const semPermissao: CtxUsuario = { ...ctx, permissoes: [] };
  await assert.rejects(contarAvisosNaoVistos(db, semPermissao), ErroSemPermissao);
  await assert.rejects(
    marcarAvisosVistos(db, semPermissao, { conversaId: base.conversaId }, relogio),
    ErroSemPermissao,
  );
});
