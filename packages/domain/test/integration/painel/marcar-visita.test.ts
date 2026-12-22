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
  ErroSemPermissao,
  type CtxUsuario,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Segunda-feira, 30/11/2026, 12h em São Paulo. O Jardim Aurora recebe de segunda a sábado, das 9h às 18h.
const T0 = new Date('2026-11-30T15:00:00Z');
const QUINTA_10H = new Date('2026-12-03T10:00:00-03:00');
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
