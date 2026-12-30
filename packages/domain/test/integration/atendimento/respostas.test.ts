import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import { criarDb, relogioFixo, CTX_AGENTE, ErroSemCtx, registrarResposta, lerRespostas } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-21T12:00:00Z');
const T1 = new Date('2026-12-21T12:05:00Z');
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  conversaId = (await criarBase(pool)).conversaId;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const registrar = (chave: string, valor: string, agora = T0, conversa = conversaId) =>
  db
    .cliente(CTX_AGENTE)
    .$transaction((tx) => registrarResposta(tx, { conversaId: conversa, chave, valor }, relogioFixo(agora)));
const linhas = async () =>
  (
    await pool.query(
      `SELECT chave, valor, "createdAt", "updatedAt" FROM "RespostasObjetivo" WHERE "conversaId" = $1 ORDER BY chave`,
      [conversaId],
    )
  ).rows;

test('a conversa nova não tem resposta', async () => {
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), conversaId), {});
});

test('a resposta fica gravada por objetivo, e a leitura devolve o valor de cada chave', async () => {
  await registrar('nome', 'Marina');
  await registrar('moradia', 'aluguel');
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), conversaId), { nome: 'Marina', moradia: 'aluguel' });
});

test('responder de novo o mesmo objetivo troca o valor e mantém uma linha só', async () => {
  await registrar('renda', 'ate_4000', T0);
  await registrar('renda', 'acima_4000', T1);
  const [linha, ...resto] = await linhas();
  assert.deepEqual(resto, []);
  assert.equal(linha.valor, 'acima_4000');
  assert.deepEqual(linha.createdAt, T0);
  assert.deepEqual(linha.updatedAt, T1);
});

test('o valor é gravado sem os espaços das pontas, e resposta vazia é recusada', async () => {
  await registrar('nome', '  Marina  ');
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), conversaId), { nome: 'Marina' });
  await assert.rejects(registrar('moradia', '   '), /resposta vazia/);
});

test('as respostas são da conversa: outra conversa não as enxerga', async () => {
  await registrar('nome', 'Marina');
  const lead = await pool.query(
    `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511999991111', now()) RETURNING id`,
  );
  const outra = await pool.query(
    `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "updatedAt")
     SELECT gen_random_uuid(), $1, "waAccountId", now() FROM "Conversas" WHERE id = $2 RETURNING id`,
    [lead.rows[0].id, conversaId],
  );
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), outra.rows[0].id), {});
});

test('as respostas são dado de lead: sem ctx, a consulta é recusada', async () => {
  await assert.rejects(lerRespostas(db.cliente(), conversaId), ErroSemCtx);
});
