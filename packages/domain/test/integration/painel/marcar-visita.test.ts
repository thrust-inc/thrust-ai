// O especialista marca a visita pelo painel (etapa 4 dos modelos de atendimento): a Laura pergunta
// o dia e o período, e quem confirma o horário e cria a visita é a equipe.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { ctxAdmin } from './apoio.ts';
import {
  criarDb,
  relogioFixo,
  lerArquivoProduto,
  importarProduto,
  horariosParaVisita,
  marcarVisitaPeloPainel,
  alterarVisitaPeloPainel,
  listarEsperandoHorario,
  resumosDasVisitas,
  lerModelosDeAtendimento,
  ErroSemPermissao,
  type CtxUsuario,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Segunda-feira, 30/11/2026, 12h em São Paulo. O Jardim Aurora recebe de segunda a sábado, das 9h às 18h.
const T0 = new Date('2026-11-30T15:00:00Z');
const QUINTA_10H = new Date('2026-12-03T10:00:00-03:00');
const modelos = lerModelosDeAtendimento(new URL('../../unit/atendimento/modelos/', import.meta.url));
let relogio: ReturnType<typeof relogioFixo>;
let ctx: CtxUsuario;
let aurora: string;
let leadId: string;
let conversaId: string;
const um = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(T0);
  ctx = await ctxAdmin(db, relogio);
  const arquivo = lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto('ficticio-jardim-aurora.json'), 'utf8')));
  aurora = (await importarProduto(db, arquivo, relogio)).produtoId;
  const wa = await um(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'w', 'p', now()) RETURNING id`,
  );
  leadId = (
    await um(`INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511', now()) RETURNING id`)
  ).id;
  // A conversa está com a equipe, como fica depois da passagem para confirmar o horário.
  conversaId = (
    await um(
      `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "produtoAtivoId", status, "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, 'com_humano', now()) RETURNING id`,
      [leadId, wa.id, aurora],
    )
  ).id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const marcar = (horario = QUINTA_10H, c = ctx, id = conversaId) =>
  marcarVisitaPeloPainel(db, c, { conversaId: id, horario }, relogio);

test('os horários livres do produto da conversa vêm agrupados por dia, no fuso dele', async () => {
  const r = await horariosParaVisita(db, ctx, conversaId, relogio);
  assert.ok(r.ok);
  assert.equal(r.produto, 'Jardim Aurora');
  assert.equal(r.visitaMarcada, null);
  const quinta = r.dias.find((d) => d.data === '2026-12-03');
  assert.ok(quinta?.horarios.includes('2026-12-03T10:00:00-03:00'));
});

test('o especialista marca a visita de um lead que não está qualificado, sem nome completo, e fica gravado quem marcou', async () => {
  const r = await marcar();
  assert.ok(r.ok);
  assert.equal(r.dataHora, '2026-12-03T10:00:00-03:00');
  const visita = await um(`SELECT * FROM "Visitas"`);
  assert.equal(visita.id, r.visitaId);
  assert.equal(visita.conversaId, conversaId);
  assert.equal(visita.produtoId, aurora);
  assert.equal(visita.agendadaPor, ctx.userId);
  assert.equal(visita.status, 'agendada');
  const evento = await um(`SELECT ator, "userId" FROM "Eventos" WHERE tipo = 'visita_agendada'`);
  assert.deepEqual(evento, { ator: 'usuario', userId: ctx.userId });
  // Marcar não muda quem está com a conversa: devolver à Laura é outra ação.
  assert.equal((await um(`SELECT status FROM "Conversas"`)).status, 'com_humano');
});

test('com a visita marcada, os horários trazem a visita, e marcar outra é recusado', async () => {
  await marcar();
  const r = await horariosParaVisita(db, ctx, conversaId, relogio);
  assert.ok(r.ok);
  assert.equal(r.visitaMarcada?.dataHora, '2026-12-03T10:00:00-03:00');
  const outra = await marcar(new Date('2026-12-04T10:00:00-03:00'));
  assert.deepEqual(outra, { ok: false, codigo: 'ja_tem_visita' });
});

test('horário fora da janela do produto, ou data inválida, é recusado e nada é gravado', async () => {
  // Domingo: o Jardim Aurora não recebe.
  assert.deepEqual(await marcar(new Date('2026-12-06T10:00:00-03:00')), { ok: false, codigo: 'horario_indisponivel' });
  assert.deepEqual(await marcar(new Date('quinta')), { ok: false, codigo: 'parametro_invalido' });
  assert.equal(Number((await um(`SELECT count(*) FROM "Visitas"`)).count), 0);
});

test('conversa sem produto não recebe visita pelo painel', async () => {
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = NULL`);
  assert.deepEqual(await marcar(), { ok: false, codigo: 'sem_produto' });
  assert.deepEqual(await horariosParaVisita(db, ctx, conversaId, relogio), { ok: false, codigo: 'sem_produto' });
});

test('sem a permissão de responder, ou em conversa que o tenant não enxerga, não marca', async () => {
  const semPermissao = { ...ctx, permissoes: ctx.permissoes.filter((p) => p !== 'conversas.responder') };
  await assert.rejects(() => marcar(QUINTA_10H, semPermissao), ErroSemPermissao);
  await assert.rejects(() => horariosParaVisita(db, semPermissao, conversaId, relogio), ErroSemPermissao);

  const outro = await um(
    `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Outra', 'incorporadora', now()) RETURNING id`,
  );
  const deOutroTenant = { ...ctx, tenantId: outro.id as string };
  assert.deepEqual(await marcar(QUINTA_10H, deOutroTenant), { ok: false, codigo: 'nao_encontrada' });
  assert.equal(Number((await um(`SELECT count(*) FROM "Visitas"`)).count), 0);
});

// Remarcar e cancelar são do especialista: a agente só passa a conversa.
test('o especialista remarca a visita para outro horário livre, e fica gravado quem remarcou', async () => {
  const r = await marcar();
  assert.ok(r.ok);
  const sexta = new Date('2026-12-04T15:00:00-03:00');
  const remarcada = await alterarVisitaPeloPainel(
    db,
    ctx,
    { visitaId: r.visitaId, acao: 'remarcar', novoHorario: sexta },
    relogio,
  );
  assert.deepEqual(remarcada, { ok: true, status: 'agendada', dataHora: '2026-12-04T15:00:00-03:00' });
  assert.deepEqual((await um(`SELECT "dataHora" FROM "Visitas"`)).dataHora, sexta);
  assert.equal((await um(`SELECT "userId" FROM "Eventos" WHERE tipo = 'visita_remarcada'`)).userId, ctx.userId);

  const domingo = new Date('2026-12-06T10:00:00-03:00');
  assert.deepEqual(
    await alterarVisitaPeloPainel(db, ctx, { visitaId: r.visitaId, acao: 'remarcar', novoHorario: domingo }, relogio),
    { ok: false, codigo: 'horario_indisponivel' },
  );
});

test('o especialista cancela a visita, e o lead pode receber outra', async () => {
  const r = await marcar();
  assert.ok(r.ok);
  const cancelada = await alterarVisitaPeloPainel(db, ctx, { visitaId: r.visitaId, acao: 'cancelar' }, relogio);
  assert.equal(cancelada.ok && cancelada.status, 'cancelada');
  assert.ok((await marcar(new Date('2026-12-04T10:00:00-03:00'))).ok);
  // Visita que não existe, ou de produto que o tenant não enxerga, não é alterada.
  assert.deepEqual(
    await alterarVisitaPeloPainel(db, ctx, { visitaId: crypto.randomUUID(), acao: 'cancelar' }, relogio),
    { ok: false, codigo: 'nao_encontrada' },
  );
  const soVe = { ...ctx, permissoes: ctx.permissoes.filter((p) => p !== 'conversas.responder') };
  await assert.rejects(
    () => alterarVisitaPeloPainel(db, soVe, { visitaId: r.visitaId, acao: 'cancelar' }, relogio),
    ErroSemPermissao,
  );
});

// A fila do especialista e o que o corretor lê: os dois saem das respostas gravadas e da definição.
async function conduzirComModelo() {
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $1`, [aurora]);
  for (const [chave, valor] of [
    ['nome', 'Ana'],
    ['moradia', 'aluguel'],
    ['renda', 'ate_4000'],
    ['convite', 'sábado de manhã'],
  ]) {
    await pool.query(
      `INSERT INTO "RespostasObjetivo" (id, "conversaId", chave, valor, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`,
      [conversaId, chave, valor],
    );
  }
}
const passagem = (motivo: string, quando = T0) =>
  pool.query(
    `INSERT INTO "Eventos" (id, tipo, entidade, "entidadeId", ator, dados, "createdAt")
     VALUES (gen_random_uuid(), 'handoff', 'Conversas', $1, 'agente', $2, $3)`,
    [conversaId, JSON.stringify({ motivo }), quando],
  );

test('esperando horário: a conversa com a equipe, passada para confirmar o horário e ainda sem visita', async () => {
  await conduzirComModelo();
  assert.deepEqual(await listarEsperandoHorario(db, ctx, modelos), []);
  await passagem('confirmar_horario');
  const [espera, ...resto] = await listarEsperandoHorario(db, ctx, modelos);
  assert.equal(resto.length, 0);
  assert.equal(espera!.conversaId, conversaId);
  assert.equal(espera!.produto, 'Jardim Aurora');
  assert.deepEqual(espera!.passadaEm, T0);
  assert.deepEqual(espera!.preferencia, ['sábado de manhã']);

  // Com a visita marcada, ou com a conversa de volta para a agente, sai da fila.
  const r = await marcar();
  assert.ok(r.ok);
  assert.deepEqual(await listarEsperandoHorario(db, ctx, modelos), []);
  await alterarVisitaPeloPainel(db, ctx, { visitaId: r.visitaId, acao: 'cancelar' }, relogio);
  assert.equal((await listarEsperandoHorario(db, ctx, modelos)).length, 1);
  await pool.query(`UPDATE "Conversas" SET status = 'ativa'`);
  assert.deepEqual(await listarEsperandoHorario(db, ctx, modelos), []);
});

test('conversa passada por outro motivo não espera horário', async () => {
  await conduzirComModelo();
  await passagem('pediu_pessoa');
  assert.deepEqual(await listarEsperandoHorario(db, ctx, modelos), []);
});

test('o resumo para o corretor sai das respostas da conversa da visita, nos campos da definição', async () => {
  await conduzirComModelo();
  const r = await marcar();
  assert.ok(r.ok);
  const resumos = await resumosDasVisitas(db, ctx, [r.visitaId, crypto.randomUUID()], modelos);
  assert.deepEqual(resumos, {
    [r.visitaId]: {
      linhas: [
        { rotulo: 'Moradia hoje', valor: 'Moro de aluguel' },
        { rotulo: 'Renda somada', valor: 'Até R$ 4.000' },
      ],
      objetivoDaVisita: 'Conhecer o apartamento e fazer a análise de crédito.',
    },
  });
});

test('visita de produto sem modelo de atendimento não tem resumo', async () => {
  const r = await marcar();
  assert.ok(r.ok);
  assert.deepEqual(await resumosDasVisitas(db, ctx, [r.visitaId], modelos), {});
});

test('o corretor, no tenant da incorporadora dona do produto, lê o resumo e não vê a fila do especialista', async () => {
  await conduzirComModelo();
  const r = await marcar();
  assert.ok(r.ok);
  const { tenantId } = await um(`SELECT "tenantId" FROM "Produtos" WHERE id = $1`, [aurora]);
  const corretor: CtxUsuario = { ...ctx, tenantId, permissoes: ['alertas.ver'] };
  const resumos = await resumosDasVisitas(db, corretor, [r.visitaId], modelos);
  assert.deepEqual(resumos[r.visitaId]?.linhas, [
    { rotulo: 'Moradia hoje', valor: 'Moro de aluguel' },
    { rotulo: 'Renda somada', valor: 'Até R$ 4.000' },
  ]);
  // De outra incorporadora, a visita não aparece.
  const outro = await um(
    `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Outra', 'incorporadora', now()) RETURNING id`,
  );
  assert.deepEqual(await resumosDasVisitas(db, { ...corretor, tenantId: outro.id }, [r.visitaId], modelos), {});
});
