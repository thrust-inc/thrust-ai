import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import { ctxAdmin, inserirLeadComConversa, inserirProduto, inserirQualificacao, inserirVisita } from './apoio.ts';
import { criarDb, relogioFixo, indicadoresDoAtendimento, numerosDoDia, type CtxUsuario } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// 15h em São Paulo. O dia de São Paulo começou às 03:00Z.
const AGORA = new Date('2026-12-01T18:00:00Z');
const min = (n: number) => new Date(AGORA.getTime() - n * 60_000);
let relogio: ReturnType<typeof relogioFixo>;
let base: Awaited<ReturnType<typeof criarBase>>;
let ctx: CtxUsuario;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
  relogio = relogioFixo(AGORA);
  ctx = await ctxAdmin(db, relogio);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function mensagem(conversaId: string, direcao: 'entrada' | 'saida', quando: Date, origem?: string) {
  await pool.query(
    `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, 'x', $4, now())`,
    [conversaId, direcao, origem ?? (direcao === 'entrada' ? 'lead' : 'agente'), quando],
  );
  if (direcao === 'entrada') {
    await pool.query(
      `UPDATE "Conversas" SET "dataUltimaEntrada" = GREATEST(COALESCE("dataUltimaEntrada", $2), $2) WHERE id = $1`,
      [conversaId, quando],
    );
  }
}
const status = (conversaId: string, s: string) =>
  pool.query(`UPDATE "Conversas" SET status = $2 WHERE id = $1`, [conversaId, s]);

test('sem conversa nenhuma, os contadores são zero e os indicadores de resposta ficam vazios', async () => {
  assert.deepEqual(await indicadoresDoAtendimento(db, ctx, relogio), {
    chatsHoje: 0,
    comEquipe: 0,
    aguardandoResposta: 0,
    aguardandoMaisDe5Min: 0,
    agendadosHoje: 0,
    primeiraRespostaSeg: null,
    taxaResposta: null,
    naTriagemHoje: 0,
    qualificadosHoje: 0,
    passadosHoje: 0,
  });
});

test('chats de hoje conta as conversas em que o lead escreveu desde a meia-noite de São Paulo', async () => {
  const ontem = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  await mensagem(base.conversaId, 'entrada', min(30));
  // 02:30Z é 23:30 de ontem em São Paulo.
  await mensagem(ontem.conversaId, 'entrada', new Date('2026-12-01T02:30:00Z'));

  assert.equal((await indicadoresDoAtendimento(db, ctx, relogio)).chatsHoje, 1);
});

test('aguardando resposta conta as conversas com a equipe em que a última palavra é do lead', async () => {
  const respondida = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  const recente = await inserirLeadComConversa(pool, base.waAccountId, '5511999990002');
  const comAgente = await inserirLeadComConversa(pool, base.waAccountId, '5511999990003');
  await status(base.conversaId, 'com_humano');
  await status(respondida.conversaId, 'com_humano');
  await status(recente.conversaId, 'com_humano');
  await mensagem(base.conversaId, 'entrada', min(20));
  await mensagem(respondida.conversaId, 'entrada', min(20));
  await mensagem(respondida.conversaId, 'saida', min(10), 'humano');
  await mensagem(recente.conversaId, 'entrada', min(2));
  await mensagem(comAgente.conversaId, 'entrada', min(20));

  const i = await indicadoresDoAtendimento(db, ctx, relogio);
  assert.equal(i.comEquipe, 3);
  assert.equal(i.aguardandoResposta, 2);
  assert.equal(i.aguardandoMaisDe5Min, 1);
});

test('agendados hoje conta as visitas marcadas hoje, sem as canceladas', async () => {
  const l2 = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  const l3 = await inserirLeadComConversa(pool, base.waAccountId, '5511999990002');
  const sabado = new Date('2026-12-05T13:00:00Z');
  const hoje = await inserirVisita(pool, { ...base, dataHora: sabado });
  const cancelada = await inserirVisita(pool, {
    ...l2,
    produtoId: base.produtoId,
    dataHora: sabado,
    status: 'cancelada',
  });
  const deOntem = await inserirVisita(pool, { ...l3, produtoId: base.produtoId, dataHora: sabado });
  await pool.query(`UPDATE "Visitas" SET "createdAt" = $2 WHERE id = ANY($1)`, [[hoje, cancelada], min(60)]);
  await pool.query(`UPDATE "Visitas" SET "createdAt" = $2 WHERE id = $1`, [deOntem, new Date('2026-11-30T15:00:00Z')]);

  assert.equal((await indicadoresDoAtendimento(db, ctx, relogio)).agendadosHoje, 1);
});

test('a 1ª resposta é a mediana do tempo entre a primeira mensagem do lead hoje e a resposta, e a taxa conta quem foi respondido', async () => {
  const b = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  const c = await inserirLeadComConversa(pool, base.waAccountId, '5511999990002');
  const semResposta = await inserirLeadComConversa(pool, base.waAccountId, '5511999990003');
  // 10 s, 30 s e 130 s: a mediana é 30 s.
  await mensagem(base.conversaId, 'entrada', min(60));
  await mensagem(base.conversaId, 'saida', new Date(min(60).getTime() + 10_000));
  await mensagem(base.conversaId, 'entrada', min(50));
  await mensagem(base.conversaId, 'saida', min(40)); // só a primeira resposta conta
  await mensagem(b.conversaId, 'entrada', min(30));
  await mensagem(b.conversaId, 'saida', new Date(min(30).getTime() + 30_000));
  await mensagem(c.conversaId, 'entrada', min(20));
  await mensagem(c.conversaId, 'saida', new Date(min(20).getTime() + 130_000));
  await mensagem(semResposta.conversaId, 'entrada', min(10));

  const i = await indicadoresDoAtendimento(db, ctx, relogio);
  assert.equal(i.chatsHoje, 4);
  assert.equal(i.primeiraRespostaSeg, 30);
  assert.equal(i.taxaResposta, 0.75);
});

/** A qualificação e o evento que diz quando ela mudou de status, como o motor os grava. */
async function qualificacao(leadId: string, produtoId: string, status: string, eventos: [string, Date][]) {
  const id = await inserirQualificacao(pool, { leadId, produtoId, status });
  for (const [para, quando] of eventos) {
    await pool.query(
      `INSERT INTO "Eventos" (id, tipo, entidade, "entidadeId", ator, dados, "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), 'qualificacao_status', 'Qualificacoes', $1, 'agente', $2, $3, $3)`,
      [id, JSON.stringify({ de: 'em_andamento', para, regra: 'modelo_de_atendimento' }), quando],
    );
  }
}

test('qualificados hoje conta o lead que ficou qualificado hoje pela regra do modelo, uma vez, e só se continua', async () => {
  // Qualificou hoje, duas vezes: voltou a em andamento no meio.
  await qualificacao(base.leadId, base.produtoId, 'qualificado', [
    ['qualificado', min(120)],
    ['em_andamento', min(90)],
    ['qualificado', min(60)],
  ]);
  // Qualificou ontem.
  const ontem = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  await qualificacao(ontem.leadId, base.produtoId, 'qualificado', [['qualificado', new Date('2026-11-30T18:00:00Z')]]);
  // Qualificou hoje e deixou de estar.
  const voltou = await inserirLeadComConversa(pool, base.waAccountId, '5511999990002');
  await qualificacao(voltou.leadId, base.produtoId, 'em_andamento', [['qualificado', min(30)]]);

  assert.equal((await indicadoresDoAtendimento(db, ctx, relogio)).qualificadosHoje, 1);
});

test('passados hoje conta a conversa que o agente passou hoje, uma vez, e não a que a equipe assumiu', async () => {
  const passagem = (conversaId: string, motivo: string, quando: Date) =>
    pool.query(
      `INSERT INTO "Eventos" (id, tipo, entidade, "entidadeId", ator, dados, "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), 'handoff', 'Conversas', $1, 'agente', $2, $3, $3)`,
      [conversaId, JSON.stringify({ motivo }), quando],
    );
  // Passada ontem e de novo hoje, por dois motivos: conta uma vez.
  await passagem(base.conversaId, 'pediu_pessoa', new Date('2026-11-30T18:00:00Z'));
  await passagem(base.conversaId, 'imovel_proprio', min(20));
  await passagem(base.conversaId, 'formulario', min(20));
  const ontem = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  await passagem(ontem.conversaId, 'pediu_pessoa', new Date('2026-11-30T18:00:00Z'));
  // Assumida pela equipe hoje: tem a data da primeira passagem, e não tem evento de passagem.
  const assumida = await inserirLeadComConversa(pool, base.waAccountId, '5511999990002');
  await pool.query(`UPDATE "Conversas" SET status = 'com_humano', "dataPrimeiraPassagem" = $2 WHERE id = $1`, [
    assumida.conversaId,
    min(10),
  ]);
  assert.equal((await indicadoresDoAtendimento(db, ctx, relogio)).passadosHoje, 1);
  // A incorporadora sem acesso ao lead não conta a conversa dele.
  assert.equal((await numerosDoDia(db, { ...ctx, tenantId: base.tenantId }, relogio)).passadosHoje, 0);
});

test('os números do dia são os mesmos dos indicadores', async () => {
  await mensagem(base.conversaId, 'entrada', min(10));
  const i = await indicadoresDoAtendimento(db, ctx, relogio);
  assert.deepEqual(await numerosDoDia(db, ctx, relogio), {
    chatsHoje: i.chatsHoje,
    qualificadosHoje: i.qualificadosHoje,
    passadosHoje: i.passadosHoje,
    agendadosHoje: i.agendadosHoje,
  });
  assert.equal(i.chatsHoje, 1);
});

test('resposta gravada antes da primeira mensagem de hoje não conta como resposta a ela', async () => {
  await mensagem(base.conversaId, 'saida', new Date('2026-12-01T02:00:00Z'));
  await mensagem(base.conversaId, 'entrada', min(10));

  const i = await indicadoresDoAtendimento(db, ctx, relogio);
  assert.equal(i.primeiraRespostaSeg, null);
  assert.equal(i.taxaResposta, 0);
});

test('o tenant vem do ctx: a incorporadora só conta as conversas e visitas a que tem acesso', async () => {
  const outroTenant = (
    await pool.query(
      `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Incorporadora Y', 'incorporadora', now()) RETURNING id`,
    )
  ).rows[0].id as string;
  const produtoY = await inserirProduto(pool, outroTenant, 'Residencial Y');
  const l2 = await inserirLeadComConversa(pool, base.waAccountId, '5511999990001');
  await mensagem(base.conversaId, 'entrada', min(10));
  await mensagem(l2.conversaId, 'entrada', min(10));
  await inserirVisita(pool, { ...base, dataHora: new Date('2026-12-05T13:00:00Z') });
  await inserirVisita(pool, { ...l2, produtoId: produtoY, dataHora: new Date('2026-12-05T13:00:00Z') });
  await pool.query(`UPDATE "Visitas" SET "createdAt" = $1`, [min(5)]);
  await pool.query(
    `INSERT INTO "AcessosLead" (id, "leadId", "tenantId", motivo, "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'agendou', $3, now())`,
    [base.leadId, base.tenantId, base.produtoId],
  );

  const daX = await indicadoresDoAtendimento(db, { ...ctx, tenantId: base.tenantId }, relogio);
  assert.equal(daX.chatsHoje, 1);
  assert.equal(daX.agendadosHoje, 1);
  const daThrust = await indicadoresDoAtendimento(db, ctx, relogio);
  assert.equal(daThrust.chatsHoje, 2);
  assert.equal(daThrust.agendadosHoje, 2);
});
