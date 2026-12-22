// A49: a equipe manda de volta para a Triagem uma conversa que estava em Conversas. Os marcadores
// da aba ficam (são histórico e decidem eventos da Meta): uma marca por cima tira a conversa da aba
// até ela virar real de novo ou passar para a equipe. A marca de conversa real sai, e com ela o nudge.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { conversaDoLead, criarCanal, receberTexto, turnsDa } from '../conversa.ts';
import { ctxAdmin, inserirVisita } from './apoio.ts';
import {
  assumirConversa,
  criarDb,
  CTX_AGENTE,
  enviarParaTriagem,
  ErroSemPermissao,
  executarAgendador,
  listarConversas,
  listarTriagem,
  marcarConversaReal,
  pegarTurnPendente,
  relogioFixo,
  transferirParaHumano,
  type CtxUsuario,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const HORA = 3600_000;
// 9h em São Paulo.
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let canal: Awaited<ReturnType<typeof criarCanal>>;
let ctx: CtxUsuario;
let id: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  relogio = relogioFixo(T0);
  ctx = await ctxAdmin(db, relogio);
  await receberTexto(db, relogio, 'oi');
  ({ id } = await conversaDoLead(pool));
  await pool.query(`UPDATE "Turns" SET status = 'ok'`);
  // O agente julgou a conversa real (A45): ela está na aba Conversas.
  await pool.query(
    `UPDATE "Conversas" SET "conversaReal" = true, "dataConversaReal" = $2, "etapaPortao" = 'aberto' WHERE id = $1`,
    [id, T0],
  );
  relogio.avancar(60_000);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const abas = async () => ({
  conversas: (await listarConversas(db, ctx, relogio)).map((c) => c.id),
  triagem: (await listarTriagem(db, ctx, relogio)).conversas.map((c) => c.id),
});
const vazias = { conversas: [] as string[], triagem: [] as string[] };
const eventosDaEquipe = async () =>
  (
    await pool.query(
      `SELECT tipo, "userId" FROM "Eventos" WHERE entidade = 'Conversas' AND ator = 'usuario' ORDER BY "createdAt", id`,
    )
  ).rows;

test('a conversa com o agente vai para a Triagem sem a marca de conversa real, e a data fica', async () => {
  assert.deepEqual(await abas(), { ...vazias, conversas: [id] });
  assert.deepEqual(await enviarParaTriagem(db, ctx, id, relogio), { ok: true });
  assert.deepEqual(await abas(), { ...vazias, triagem: [id] });
  const c = await conversaDoLead(pool);
  assert.deepEqual(
    [c.status, c.conversaReal, c.turnoConversaReal, c.dataConversaReal, c.dataEnvioTriagem, c.etapaPortao],
    ['ativa', false, null, T0, relogio.agora(), 'aberto'],
  );
  assert.deepEqual(await eventosDaEquipe(), [{ tipo: 'conversa_enviada_triagem', userId: ctx.userId }]);
  // Na Triagem, ela fica no estado de quem passou pelo portão e não conversou.
  assert.equal((await listarTriagem(db, ctx, relogio)).conversas[0]?.triagem, 'sem_conversa');
});

test('a conversa com a equipe volta para o agente e vai para a Triagem', async () => {
  assert.ok((await assumirConversa(db, ctx, id, relogio)).ok);
  relogio.avancar(60_000);
  assert.deepEqual(await enviarParaTriagem(db, ctx, id, relogio), { ok: true });
  assert.deepEqual(await abas(), { ...vazias, triagem: [id] });
  const c = await conversaDoLead(pool);
  assert.deepEqual([c.status, c.conversaReal], ['ativa', false]);
  assert.deepEqual(await eventosDaEquipe(), [
    { tipo: 'conversa_assumida', userId: ctx.userId },
    { tipo: 'conversa_devolvida', userId: ctx.userId },
    { tipo: 'conversa_enviada_triagem', userId: ctx.userId },
  ]);
});

test('a passagem pela equipe e a visita não seguram a conversa em Conversas', async () => {
  assert.ok((await assumirConversa(db, ctx, id, relogio)).ok);
  const { leadId } = await conversaDoLead(pool);
  await inserirVisita(pool, { leadId, conversaId: id, produtoId: canal.produtoId, dataHora: T0, status: 'cancelada' });
  assert.ok((await enviarParaTriagem(db, ctx, id, relogio)).ok);
  assert.deepEqual(await abas(), { ...vazias, triagem: [id] });
});

test('na Triagem, a conversa não recebe nudge', async () => {
  assert.ok((await enviarParaTriagem(db, ctx, id, relogio)).ok);
  relogio.avancar(3 * HORA);
  await executarAgendador(db, relogio);
  assert.equal((await turnsDa(pool, id)).filter((t) => t.trigger === 'nudge').length, 0);
});

test('volta para Conversas quando vira real de novo', async () => {
  assert.ok((await enviarParaTriagem(db, ctx, id, relogio)).ok);
  relogio.avancar(60_000);
  await db.cliente(CTX_AGENTE).$transaction((tx) => marcarConversaReal(tx, id, relogio));
  assert.deepEqual(await abas(), { ...vazias, conversas: [id] });
  const c = await conversaDoLead(pool);
  assert.deepEqual([c.conversaReal, c.dataConversaReal, c.dataEnvioTriagem], [true, T0, null]);
});

test('volta para Conversas quando a equipe assume', async () => {
  assert.ok((await enviarParaTriagem(db, ctx, id, relogio)).ok);
  assert.ok((await assumirConversa(db, ctx, id, relogio)).ok);
  assert.deepEqual(await abas(), { ...vazias, conversas: [id] });
  assert.equal((await conversaDoLead(pool)).dataEnvioTriagem, null);
});

test('volta para Conversas quando o agente passa para a equipe', async () => {
  assert.ok((await enviarParaTriagem(db, ctx, id, relogio)).ok);
  await receberTexto(db, relogio, 'quero falar com uma pessoa');
  relogio.avancar(10_000);
  const pego = await pegarTurnPendente(db, { conversaId: id, workerId: 'w', relogio });
  assert.ok(pego);
  const r = await transferirParaHumano(
    db,
    { turnId: pego.id, workerId: 'w' },
    {
      motivo: 'reclamacao',
      mensagem: 'Vou chamar alguém da equipe.',
      modelo: { motivos: ['reclamacao'], devida: null },
    },
    relogio,
  );
  assert.ok(r.ok);
  assert.deepEqual(await abas(), { ...vazias, conversas: [id] });
  assert.equal((await conversaDoLead(pool)).dataEnvioTriagem, null);
});

test('só vale para conversa em Conversas, com a permissão e no que o tenant enxerga', async () => {
  await assert.rejects(enviarParaTriagem(db, { ...ctx, permissoes: ['alertas.ver'] }, id, relogio), ErroSemPermissao);
  assert.deepEqual(await enviarParaTriagem(db, { ...ctx, tenantId: canal.tenantId }, id, relogio), {
    ok: false,
    codigo: 'nao_encontrada',
  });
  assert.ok((await enviarParaTriagem(db, ctx, id, relogio)).ok);
  // Já está na Triagem.
  assert.deepEqual(await enviarParaTriagem(db, ctx, id, relogio), { ok: false, codigo: 'estado_invalido' });
  await pool.query(`UPDATE "Conversas" SET status = 'encerrada', "dataEnvioTriagem" = NULL WHERE id = $1`, [id]);
  assert.deepEqual(await enviarParaTriagem(db, ctx, id, relogio), { ok: false, codigo: 'estado_invalido' });
});
