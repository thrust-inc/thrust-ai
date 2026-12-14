// Liberar para o agente (A46): a equipe abre o portão de uma conversa da Triagem.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { conversaDoLead, criarCanal, jobsDa, apagarJobs, receberTexto, turnsDa } from '../conversa.ts';
import { ctxAdmin } from './apoio.ts';
import {
  criarDb,
  ErroSemPermissao,
  JANELA_MS,
  liberarParaAgente,
  obterConversa,
  relogioFixo,
  type CtxUsuario,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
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
  await pool.query(`UPDATE "Conversas" SET "etapaPortao" = 'nome', "tentativasPortao" = 2`);
  await apagarJobs(pool);
  relogio.avancar(60_000);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const nossaMensagem = () =>
  pool.query(
    `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'saida', 'sistema', 'x', $2, now())`,
    [id, relogio.agora()],
  );

test('com a última mensagem do lead e a janela aberta, abre o portão sem a marca e cria o turno na hora', async () => {
  assert.deepEqual(await liberarParaAgente(db, ctx, id, relogio), { ok: true, agente: 'responde_agora' });
  const c = await conversaDoLead(pool);
  assert.deepEqual(
    [c.etapaPortao, c.motivoAberturaPortao, c.dataAberturaPortao, c.conversaReal, c.dataConversaReal],
    ['aberto', 'equipe', relogio.agora(), false, null],
  );
  const turno = (await turnsDa(pool, id)).at(-1);
  assert.deepEqual([turno.trigger, turno.status, turno.runAt], ['mensagem_lead', 'pendente', relogio.agora()]);
  assert.equal((await jobsDa(pool, 'rodarTurno')).length, 1);
  const evento = (await pool.query(`SELECT ator, "userId", dados FROM "Eventos" WHERE tipo = 'portao_aberto'`)).rows[0];
  assert.deepEqual(evento, { ator: 'usuario', userId: ctx.userId, dados: { etapa: 'nome', motivo: 'equipe' } });
});

test('com turno pendente ou rodando, não cria outro (A2)', async () => {
  for (const status of ['pendente', 'rodando']) {
    await pool.query(`UPDATE "Turns" SET status = $1::"StatusTurn"`, [status]);
    await pool.query(`UPDATE "Conversas" SET "etapaPortao" = 'nome'`);
    assert.deepEqual(await liberarParaAgente(db, ctx, id, relogio), { ok: true, agente: 'responde_agora' });
    assert.equal((await turnsDa(pool, id)).length, 1, status);
  }
});

test('com a última mensagem nossa, o agente entra na próxima do lead', async () => {
  await nossaMensagem();
  assert.deepEqual(await liberarParaAgente(db, ctx, id, relogio), { ok: true, agente: 'proxima_mensagem' });
  assert.equal((await turnsDa(pool, id)).length, 1);
});

test('com a janela fechada, abre o portão e avisa que o agente só responde quando o lead escrever', async () => {
  relogio.avancar(JANELA_MS);
  assert.deepEqual(await liberarParaAgente(db, ctx, id, relogio), { ok: true, agente: 'janela_fechada' });
  assert.equal((await turnsDa(pool, id)).length, 1);
  assert.equal((await conversaDoLead(pool)).etapaPortao, 'aberto');
});

test('só vale para quem está no portão, com a permissão e no que o tenant enxerga', async () => {
  assert.equal((await obterConversa(db, ctx, id, relogio))?.noPortao, true);
  await assert.rejects(liberarParaAgente(db, { ...ctx, permissoes: ['alertas.ver'] }, id, relogio), ErroSemPermissao);
  assert.deepEqual(await liberarParaAgente(db, { ...ctx, tenantId: canal.tenantId }, id, relogio), {
    ok: false,
    codigo: 'nao_encontrada',
  });
  await pool.query(`UPDATE "Conversas" SET "etapaPortao" = 'aberto'`);
  assert.deepEqual(await liberarParaAgente(db, ctx, id, relogio), { ok: false, codigo: 'estado_invalido' });
  assert.equal((await obterConversa(db, ctx, id, relogio))?.noPortao, false);
});
