import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase, inserirTurn, inserirMensagemSaida } from '../fixtures.ts';

const pool = novoPool();
let base: Awaited<ReturnType<typeof criarBase>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
});
after(() => pool.end());

const violaUnico = { code: '23505' };

test('recusa 2 Turns pendentes na mesma conversa', async () => {
  await inserirTurn(pool, base.conversaId, 'pendente');
  await assert.rejects(inserirTurn(pool, base.conversaId, 'pendente'), violaUnico);
});

test('recusa 2 Turns rodando na mesma conversa', async () => {
  await inserirTurn(pool, base.conversaId, 'rodando');
  await assert.rejects(inserirTurn(pool, base.conversaId, 'rodando'), violaUnico);
});

test('aceita 1 Turn pendente e 1 rodando, e vários terminados', async () => {
  await inserirTurn(pool, base.conversaId, 'pendente');
  await inserirTurn(pool, base.conversaId, 'rodando');
  await inserirTurn(pool, base.conversaId, 'ok');
  await inserirTurn(pool, base.conversaId, 'ok');
});

test('recusa 2 mensagens enviando na mesma conversa', async () => {
  await inserirMensagemSaida(pool, base.conversaId, 'enviando');
  await assert.rejects(inserirMensagemSaida(pool, base.conversaId, 'enviando'), violaUnico);
  await inserirMensagemSaida(pool, base.conversaId, 'pendente');
  await inserirMensagemSaida(pool, base.conversaId, 'pendente');
});

test('recusa 2 visitas agendadas para o mesmo lead e produto (A5)', async () => {
  const visita = (status: string) =>
    pool.query(
      `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", status, "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, now(), $4, now())`,
      [base.leadId, base.produtoId, base.conversaId, status],
    );
  await visita('agendada');
  await assert.rejects(visita('agendada'), violaUnico);
  await visita('cancelada');
  await visita('realizada');
});

test('recusa Qualificacoes repetida para o mesmo lead e produto', async () => {
  const qualificacao = () =>
    pool.query(
      `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now())`,
      [base.leadId, base.produtoId],
    );
  await qualificacao();
  await assert.rejects(qualificacao(), violaUnico);
});

test('recusa waMessageId repetido', async () => {
  const mensagem = () =>
    pool.query(
      `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, "waMessageId", "updatedAt")
       VALUES (gen_random_uuid(), $1, 'entrada', 'lead', 'wamid.X', now())`,
      [base.conversaId],
    );
  await mensagem();
  await assert.rejects(mensagem(), violaUnico);
});
