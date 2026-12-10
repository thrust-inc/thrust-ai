import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import {
  ctxAdmin,
  inserirAviso,
  inserirLeadComConversa,
  inserirProduto,
  inserirQualificacao,
  inserirVisita,
} from './apoio.ts';
import {
  criarDb,
  relogioFixo,
  listarVisitas,
  listarLeadsQualificados,
  listarIndicacoesPendentes,
  marcarAvisosVistos,
  ErroSemPermissao,
  type CtxUsuario,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const SABADO_10H = new Date('2026-12-05T13:00:00Z');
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

test('a visita com aviso não visto aparece como nova, e deixa de ser quando alguém abre', async () => {
  const visitaId = await inserirVisita(pool, { ...base, dataHora: SABADO_10H });
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'visita_nova', visitaId });

  let [v] = await listarVisitas(db, ctx);
  assert.equal(v?.id, visitaId);
  assert.equal(v?.nova, true);
  assert.equal(v?.produto, 'Residencial Teste');
  assert.equal(v?.lead.telefone, '5511999990000');
  assert.deepEqual(v?.dataHora, SABADO_10H);
  assert.equal(v?.fusoHorario, 'America/Sao_Paulo');
  assert.equal(v?.status, 'agendada');

  await marcarAvisosVistos(db, ctx, { visitaId }, relogio);
  [v] = await listarVisitas(db, ctx);
  assert.equal(v?.nova, false);
});

test('duas visitas agendadas no mesmo horário do mesmo produto levam a marca de 2ª visita', async () => {
  const outro = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001', 'Paulo');
  const sozinha = await inserirLeadComConversa(pool, base.waAccountId, '5511999990002');
  const a = await inserirVisita(pool, { ...base, dataHora: SABADO_10H });
  const b = await inserirVisita(pool, { ...outro, produtoId: base.produtoId, dataHora: SABADO_10H });
  const c = await inserirVisita(pool, {
    ...sozinha,
    produtoId: base.produtoId,
    dataHora: new Date(SABADO_10H.getTime() + 3600_000),
  });

  const lista = await listarVisitas(db, ctx);
  const marca = new Map(lista.map((v) => [v.id, v.outrasNoMesmoHorario]));
  assert.equal(marca.get(a), 1);
  assert.equal(marca.get(b), 1);
  assert.equal(marca.get(c), 0);
});

test('visita cancelada no mesmo horário não conta como 2ª visita', async () => {
  const outro = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  const a = await inserirVisita(pool, { ...base, dataHora: SABADO_10H });
  await inserirVisita(pool, { ...outro, produtoId: base.produtoId, dataHora: SABADO_10H, status: 'cancelada' });

  const lista = await listarVisitas(db, ctx);
  assert.equal(lista.find((v) => v.id === a)?.outrasNoMesmoHorario, 0);
});

test('as visitas novas vêm primeiro, e depois as demais pela data da visita', async () => {
  const l2 = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  const l3 = await inserirLeadComConversa(pool, base.waAccountId, '5511999990002');
  const cedo = await inserirVisita(pool, { ...base, dataHora: new Date('2026-12-03T13:00:00Z') });
  const tarde = await inserirVisita(pool, {
    ...l2,
    produtoId: base.produtoId,
    dataHora: new Date('2026-12-09T13:00:00Z'),
  });
  const nova = await inserirVisita(pool, {
    ...l3,
    produtoId: base.produtoId,
    dataHora: new Date('2026-12-07T13:00:00Z'),
  });
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: l3.conversaId, tipo: 'visita_nova', visitaId: nova });

  assert.deepEqual(
    (await listarVisitas(db, ctx)).map((v) => v.id),
    [nova, cedo, tarde],
  );
});

test('a lista de leads traz só os qualificados, com produto, persona e resumo, do mais recente ao mais antigo', async () => {
  const l2 = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001', 'Paulo');
  const l3 = await inserirLeadComConversa(pool, base.waAccountId, '5511999990002');
  const antiga = await inserirQualificacao(pool, {
    ...base,
    resumo: 'Casal, primeiro imóvel.',
    updatedAt: new Date('2026-11-28T12:00:00Z'),
  });
  const recente = await inserirQualificacao(pool, {
    ...l2,
    produtoId: base.produtoId,
    updatedAt: new Date('2026-11-30T12:00:00Z'),
  });
  await inserirQualificacao(pool, { ...l3, produtoId: base.produtoId, status: 'em_andamento' });
  const persona = (
    await pool.query(
      `INSERT INTO "PerfisComprador" (id, "produtoId", codigo, nome, "updatedAt")
       VALUES (gen_random_uuid(), $1, 'primeiro_imovel', 'Primeiro imóvel', now()) RETURNING id`,
      [base.produtoId],
    )
  ).rows[0];
  await pool.query(`UPDATE "Qualificacoes" SET "perfilCompradorId" = $1 WHERE id = $2`, [persona.id, antiga]);

  const lista = await listarLeadsQualificados(db, ctx);
  assert.deepEqual(
    lista.map((q) => q.id),
    [recente, antiga],
  );
  assert.equal(lista[0]?.lead.nome, 'Paulo');
  assert.equal(lista[0]?.persona, null);
  assert.equal(lista[1]?.produto, 'Residencial Teste');
  assert.equal(lista[1]?.persona, 'Primeiro imóvel');
  assert.equal(lista[1]?.resumo, 'Casal, primeiro imóvel.');
  assert.equal(lista[1]?.conversaId, base.conversaId);
});

test('o lead qualificado com visita agendada no produto traz a data da visita', async () => {
  await inserirQualificacao(pool, base);
  await inserirVisita(pool, { ...base, dataHora: SABADO_10H });

  const [q] = await listarLeadsQualificados(db, ctx);
  assert.deepEqual(q?.visitaEm, SABADO_10H);
});

test('o tenant vem do ctx: a incorporadora vê só os leads e as visitas dos produtos dela', async () => {
  const outroTenant = (
    await pool.query(
      `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Incorporadora Y', 'incorporadora', now()) RETURNING id`,
    )
  ).rows[0].id as string;
  const produtoY = await inserirProduto(pool, outroTenant, 'Residencial Y');
  const l2 = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  const visitaX = await inserirVisita(pool, { ...base, dataHora: SABADO_10H });
  await inserirVisita(pool, { ...l2, produtoId: produtoY, dataHora: SABADO_10H });
  const qualX = await inserirQualificacao(pool, base);
  await inserirQualificacao(pool, { ...l2, produtoId: produtoY });

  const daX: CtxUsuario = { ...ctx, tenantId: base.tenantId };
  assert.deepEqual(
    (await listarVisitas(db, daX)).map((v) => v.id),
    [visitaX],
  );
  assert.deepEqual(
    (await listarLeadsQualificados(db, daX)).map((q) => q.id),
    [qualX],
  );
  // A equipe da Thrust, no tenant da plataforma, vê os dois.
  assert.equal((await listarVisitas(db, ctx)).length, 2);
  assert.equal((await listarLeadsQualificados(db, ctx)).length, 2);
});

// ---------- Leads marcados para indicação (A37) ----------

test('a lista de indicações traz o lead, o produto de origem e o motivo, com as não vistas primeiro', async () => {
  const outro = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001', 'Paulo');
  const antiga = await inserirAviso(pool, {
    tenantId: ctx.tenantId,
    conversaId: base.conversaId,
    tipo: 'indicacao_pendente',
    payload: { motivo: 'produto_nao_serve', produtoOrigemId: base.produtoId },
    createdAt: new Date(T0.getTime() - 3600_000),
  });
  const semOrigem = await inserirAviso(pool, {
    tenantId: ctx.tenantId,
    conversaId: outro.conversaId,
    tipo: 'indicacao_pendente',
    payload: { motivo: 'sem_produto', produtoOrigemId: null },
    createdAt: T0,
  });
  // Handoff não é indicação.
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: base.conversaId, tipo: 'handoff' });

  let lista = await listarIndicacoesPendentes(db, ctx);
  assert.deepEqual(
    lista.map((i) => [i.id, i.motivo, i.produtoOrigem, i.nova, i.conversaId]),
    [
      [semOrigem, 'sem_produto', null, true, outro.conversaId],
      [antiga, 'produto_nao_serve', 'Residencial Teste', true, base.conversaId],
    ],
  );
  assert.equal(lista[0]?.lead.nome, 'Paulo');
  assert.equal(lista[0]?.lead.telefone, '5511999990001');
  assert.deepEqual(lista[0]?.marcadoEm, T0);

  // A equipe abre a conversa do Paulo: o aviso dele deixa de ser novo e vai para o fim.
  await marcarAvisosVistos(db, ctx, { conversaId: outro.conversaId }, relogio);
  lista = await listarIndicacoesPendentes(db, ctx);
  assert.deepEqual(
    lista.map((i) => [i.id, i.nova]),
    [
      [antiga, true],
      [semOrigem, false],
    ],
  );
});

test('a lista de indicações é da equipe que recebe o aviso: outro tenant não vê, e sem alertas.ver é recusada', async () => {
  await inserirAviso(pool, {
    tenantId: ctx.tenantId,
    conversaId: base.conversaId,
    tipo: 'indicacao_pendente',
    payload: { motivo: 'pediu_outro_produto', produtoOrigemId: base.produtoId },
  });
  assert.deepEqual(await listarIndicacoesPendentes(db, { ...ctx, tenantId: base.tenantId }), []);
  await assert.rejects(listarIndicacoesPendentes(db, { ...ctx, permissoes: [] }), ErroSemPermissao);
});
