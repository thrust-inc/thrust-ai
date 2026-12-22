import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  lerArquivoProduto,
  importarProduto,
  agendarVisita,
  alterarVisita,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Segunda-feira, 30/11/2026, 12h em São Paulo. O Jardim Aurora recebe de segunda a sábado, das 9h às 18h.
const T0 = new Date('2026-11-30T15:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
const arquivo = (nome: string) => lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto(nome), 'utf8')));
let aurora: string;
let mirante: string;
let leadId: string;
let conversaId: string;
const um = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(T0);
  aurora = (await importarProduto(db, arquivo('ficticio-jardim-aurora.json'), relogio)).produtoId;
  mirante = (await importarProduto(db, arquivo('ficticio-mirante-do-rio.json'), relogio)).produtoId;
  const wa = await um(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'w', 'p', now()) RETURNING id`,
  );
  leadId = (
    await um(`INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511', now()) RETURNING id`)
  ).id;
  conversaId = (
    await um(
      `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
      [leadId, wa.id],
    )
  ).id;
  const atribuicao = await um(
    `INSERT INTO "AtribuicoesAnuncio" (id, "conversaId", "anuncioId", "sourceId", "ctwaClid", "dataReferral", "updatedAt")
     SELECT gen_random_uuid(), $1, id, "sourceId", 'clid', now(), now() FROM "AnunciosMeta" WHERE "sourceId" = 'ficticio-aurora-01' RETURNING id`,
    [conversaId],
  );
  await pool.query(`UPDATE "Conversas" SET "atribuicaoAtivaId" = $2 WHERE id = $1`, [conversaId, atribuicao.id]);
  await qualificar(aurora);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function qualificar(produtoId: string, status = 'qualificado') {
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())
     ON CONFLICT ("leadId", "produtoId") DO UPDATE SET status = EXCLUDED.status`,
    [leadId, produtoId, status],
  );
}
const tx = <T>(fn: (t: Parameters<Parameters<ReturnType<typeof db.cliente>['$transaction']>[0]>[0]) => Promise<T>) =>
  db.cliente(CTX_AGENTE).$transaction(fn);
const agendar = (horario: string, produtoId = aurora, nomeCompleto = 'Maria da Silva') =>
  tx((t) => agendarVisita(t, { leadId, conversaId, produtoId, horario: new Date(horario), nomeCompleto }, relogio));
const alterar = (args: Parameters<typeof alterarVisita>[1]) => tx((t) => alterarVisita(t, args, relogio));
const visitas = async () =>
  (await pool.query(`SELECT * FROM "Visitas" ORDER BY "createdAt"`)).rows as Record<string, unknown>[];
const contar = async (tabela: string) => Number((await um(`SELECT count(*) FROM "${tabela}"`)).count);

test('agendar grava a visita, o aviso, o evento da Meta, o acesso e o nome completo, na mesma transação', async () => {
  const r = await agendar('2026-12-03T10:00:00-03:00');
  assert.ok(r.ok);
  assert.equal(r.dataHora, '2026-12-03T10:00:00-03:00');
  assert.equal(r.diaSemana, 'quinta-feira');
  assert.match(r.endereco ?? '', /Rua das Acácias, 100/);
  const [v] = await visitas();
  assert.equal(v!.status, 'agendada');
  assert.equal(v!.dataEnvioConfirmacao, null);
  const aviso = await um(`SELECT tipo, "visitaId", payload FROM "Notificacoes"`);
  assert.equal(aviso.tipo, 'visita_nova');
  assert.equal(aviso.visitaId, v!.id);
  // Quem agendou conversou de fato: o LeadSubmitted sai junto, e antes (A47).
  const eventos = await pool.query(
    `SELECT "eventName", status FROM "EventosMeta" WHERE destino = 'mensagens' ORDER BY id`,
  );
  assert.deepEqual(eventos.rows, [
    { eventName: 'LeadSubmitted', status: 'pendente' },
    { eventName: 'InitiateCheckout', status: 'pendente' },
  ]);
  assert.ok((await um(`SELECT "dataConversaReal" AS d FROM "Conversas" WHERE id = $1`, [conversaId])).d);
  assert.equal((await um(`SELECT motivo FROM "AcessosLead"`)).motivo, 'agendou');
  assert.equal((await um(`SELECT "nomeCompleto" FROM "Leads"`)).nomeCompleto, 'Maria da Silva');
});

test('a visita não depende da qualificação do lead no produto, nem do nome completo', async () => {
  // Quem marca é o especialista: lead em andamento, ou sem qualificação nenhuma no produto, recebe visita.
  await qualificar(aurora, 'em_andamento');
  const r = await tx((t) =>
    agendarVisita(
      t,
      { leadId, conversaId, produtoId: aurora, horario: new Date('2026-12-03T10:00:00-03:00') },
      relogio,
    ),
  );
  assert.ok(r.ok);
  const outro = await tx((t) =>
    agendarVisita(
      t,
      { leadId, conversaId, produtoId: mirante, horario: new Date('2026-12-03T10:00:00-03:00') },
      relogio,
    ),
  );
  assert.ok(outro.ok);
  assert.equal(await contar('Visitas'), 2);
  assert.equal((await um(`SELECT "nomeCompleto" FROM "Leads"`)).nomeCompleto, null);
});

test('horário fora da janela recebe horario_indisponivel', async () => {
  for (const horario of [
    '2026-12-06T10:00:00-03:00', // domingo
    '2026-12-03T19:00:00-03:00', // depois das 18h
    '2026-12-03T10:30:00-03:00', // fora da grade de hora em hora
    '2026-11-30T13:00:00-03:00', // menos de 2 h de antecedência
    '2026-12-20T10:00:00-03:00', // além de 14 dias
  ]) {
    const r = await agendar(horario);
    assert.equal(r.ok ? null : r.codigo, 'horario_indisponivel', horario);
  }
  assert.equal(await contar('Visitas'), 0);
});

test('segunda visita ativa no mesmo produto é recusada', async () => {
  assert.ok((await agendar('2026-12-03T10:00:00-03:00')).ok);
  const r = await agendar('2026-12-04T10:00:00-03:00');
  assert.ok(!r.ok);
  assert.equal(r.codigo, 'parametro_invalido');
  assert.match(r.orientacao, /alterarVisita/);
  assert.equal(await contar('Visitas'), 1);
});

test('visita com menos de 24 h já nasce com a confirmação marcada', async () => {
  await agendar('2026-12-01T10:00:00-03:00');
  const [v] = await visitas();
  assert.deepEqual(v!.dataEnvioConfirmacao, T0);
  assert.equal(v!.dataEnvioLembrete, null);
});

test('agendar limpa o dataOptOut e registra em Eventos', async () => {
  await pool.query(`UPDATE "Conversas" SET "dataOptOut" = now() - interval '1 day' WHERE id = $1`, [conversaId]);
  await agendar('2026-12-03T10:00:00-03:00');
  assert.equal((await um(`SELECT "dataOptOut" FROM "Conversas"`)).dataOptOut, null);
  assert.ok(await um(`SELECT 1 FROM "Eventos" WHERE tipo = 'opt_out_desfeito'`));
});

test('o aviso diz quando já há outra visita no mesmo horário', async () => {
  const outro = await um(
    `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5522', now()) RETURNING id`,
  );
  await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, '2026-12-03T13:00:00Z', now())`,
    [outro.id, aurora, conversaId],
  );
  await agendar('2026-12-03T10:00:00-03:00');
  const aviso = await um(`SELECT payload FROM "Notificacoes"`);
  assert.equal(aviso.payload.visitasNoMesmoHorario, 2);
});

test('remarcar limpa e recalcula as marcas, registra em Eventos e não gera novo evento da Meta', async () => {
  await agendar('2026-12-01T10:00:00-03:00'); // < 24 h: confirmação marcada
  const [v] = await visitas();
  const r = await alterar({
    leadId,
    visitaId: v!.id as string,
    acao: 'remarcar',
    novoHorario: new Date('2026-12-05T11:00:00-03:00'),
  });
  assert.ok(r.ok);
  const [depois] = await visitas();
  assert.deepEqual(depois!.dataHora, new Date('2026-12-05T14:00:00Z'));
  assert.equal(depois!.dataEnvioConfirmacao, null, 'remarcada para mais de 24 h, a confirmação volta a ser enviada');
  assert.equal(
    await contar('EventosMeta'),
    4,
    'dois momentos, cada um com os dois destinos, e a remarcação não grava outro',
  );
  assert.ok(await um(`SELECT 1 FROM "Eventos" WHERE tipo = 'visita_remarcada'`));
});

test('remarcar para menos de 24 h marca a confirmação como feita', async () => {
  await agendar('2026-12-05T11:00:00-03:00');
  const [v] = await visitas();
  await alterar({
    leadId,
    visitaId: v!.id as string,
    acao: 'remarcar',
    novoHorario: new Date('2026-12-01T09:00:00-03:00'),
  });
  assert.deepEqual((await visitas())[0]!.dataEnvioConfirmacao, T0);
});

test('remarcar para horário fora da janela recebe horario_indisponivel', async () => {
  await agendar('2026-12-03T10:00:00-03:00');
  const [v] = await visitas();
  const r = await alterar({
    leadId,
    visitaId: v!.id as string,
    acao: 'remarcar',
    novoHorario: new Date('2026-12-06T10:00:00-03:00'),
  });
  assert.equal(r.ok ? null : r.codigo, 'horario_indisponivel');
});

test('cancelar muda o status e registra em Eventos', async () => {
  await agendar('2026-12-03T10:00:00-03:00');
  const [v] = await visitas();
  assert.ok((await alterar({ leadId, visitaId: v!.id as string, acao: 'cancelar' })).ok);
  assert.equal((await visitas())[0]!.status, 'cancelada');
  assert.ok(await um(`SELECT 1 FROM "Eventos" WHERE tipo = 'visita_cancelada'`));
});

test('visita de outro lead ou que já passou não é alterada', async () => {
  await agendar('2026-12-01T10:00:00-03:00');
  const [v] = await visitas();
  const outro = crypto.randomUUID();
  const r = await alterar({ leadId: outro, visitaId: v!.id as string, acao: 'cancelar' });
  assert.equal(r.ok ? null : r.codigo, 'visita_nao_encontrada');
  relogio.avancar(48 * 3600_000);
  const passada = await alterar({ leadId, visitaId: v!.id as string, acao: 'cancelar' });
  assert.equal(passada.ok ? null : passada.codigo, 'fora_do_horario');
});

test('com o local da visita preenchido, agendar devolve o local, e não o endereço do produto', async () => {
  await pool.query(`UPDATE "Produtos" SET "enderecoVisita" = $2 WHERE id = $1`, [
    aurora,
    'Av. das Palmeiras, 50, Centro',
  ]);
  const r = await agendar('2026-12-03T10:00:00-03:00');
  assert.ok(r.ok);
  assert.equal(r.endereco, 'Av. das Palmeiras, 50, Centro');
});
