import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  lerModelosDeAtendimento,
  lerRespostas,
  registrarRespostaDoLead,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-21T12:00:00Z'));
const modelo = lerModelosDeAtendimento(new URL('../../unit/atendimento/modelos/', import.meta.url)).get('teste')!;
let base: Awaited<ReturnType<typeof criarBase>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste', status = 'ativo' WHERE id = $1`, [
    base.produtoId,
  ]);
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [base.conversaId, base.produtoId]);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const registrar = (chave: string, valor: string) =>
  db
    .cliente(CTX_AGENTE)
    .$transaction((tx) =>
      registrarRespostaDoLead(
        tx,
        { conversaId: base.conversaId, leadId: base.leadId, produtoId: base.produtoId, chave, valor },
        modelo,
        relogio,
      ),
    );
const um = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
const qualificacao = () => um(`SELECT status, origem FROM "Qualificacoes" WHERE "leadId" = $1`, [base.leadId]);
const conversa = () => um(`SELECT "conversaReal" FROM "Conversas" WHERE id = $1`, [base.conversaId]);

test('a resposta é gravada e a ferramenta devolve o próximo objetivo', async () => {
  const r = await registrar('nome', 'Marina');
  assert.ok(r.ok);
  assert.equal(r.atendimento.objetivoDaVez?.chave, 'moradia');
  assert.deepEqual(r.atendimento.objetivoDaVez?.opcoes, [
    { valor: 'aluguel', rotulo: 'Moro de aluguel' },
    { valor: 'familia', rotulo: 'Moro com a família' },
    { valor: 'propria', rotulo: 'Moro em casa própria' },
  ]);
  assert.equal(r.atendimento.depois?.chave, 'renda');
  assert.deepEqual(r.atendimento.respondidos, [{ chave: 'nome', resposta: 'Marina' }]);
  assert.equal(r.atendimento.passagem, null);
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), base.conversaId), { nome: 'Marina' });
});

test('o objetivo com o papel de nome grava como o lead quer ser chamado', async () => {
  await registrar('nome', 'Marina');
  assert.equal((await um(`SELECT "nomePreferido" FROM "Leads" WHERE id = $1`, [base.leadId])).nomePreferido, 'Marina');
});

test('a resposta recusada pelo motor não é gravada e volta com a orientação', async () => {
  const fora = await registrar('renda', '3 mil');
  assert.ok(!fora.ok);
  assert.equal(fora.codigo, 'parametro_invalido');
  assert.match(fora.orientacao, /ate_4000, acima_4000/);

  const travado = await registrar('convite', 'aceitou');
  assert.ok(!travado.ok);
  assert.equal(travado.codigo, 'fora_de_ordem');
  assert.match(travado.orientacao, /renda/);

  const desconhecido = await registrar('fgts', 'sim');
  assert.ok(!desconhecido.ok);
  assert.match(desconhecido.orientacao, /nome, moradia, renda, convite/);
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), base.conversaId), {});
});

test('a resposta que leva ao especialista volta com a passagem devida, e o lead não é qualificado', async () => {
  await registrar('nome', 'Marina');
  await registrar('renda', 'ate_4000');
  const r = await registrar('moradia', 'propria');
  assert.ok(r.ok);
  assert.equal(r.atendimento.objetivoDaVez, null);
  assert.equal(r.atendimento.passagem?.motivo, 'imovel_proprio');
  assert.match(r.orientacao, /transferirParaHumano/);
  assert.equal((await qualificacao()).status, 'em_andamento');
});

test('quem responde os objetivos da qualificação fica qualificado, uma vez, com acesso do tenant ao lead', async () => {
  await registrar('nome', 'Marina');
  await registrar('moradia', 'aluguel');
  assert.equal((await qualificacao()).status, 'em_andamento');
  await registrar('renda', 'ate_4000');
  assert.deepEqual(await qualificacao(), { status: 'qualificado', origem: 'agente' });
  assert.equal((await pool.query(`SELECT 1 FROM "AcessosLead" WHERE "leadId" = $1`, [base.leadId])).rowCount, 1);
  await registrar('convite', 'aceitou');
  const eventos = await pool.query(
    `SELECT dados FROM "Eventos" WHERE tipo = 'qualificacao_status' AND dados->>'para' = 'qualificado'`,
  );
  assert.equal(eventos.rowCount, 1);
});

test('a resposta corrigida para uma que leva ao especialista tira a qualificação', async () => {
  await registrar('nome', 'Marina');
  await registrar('moradia', 'aluguel');
  await registrar('renda', 'ate_4000');
  await registrar('moradia', 'propria');
  assert.equal((await qualificacao()).status, 'em_andamento');
});

test('a qualificação feita pela equipe não é mexida pelo motor', async () => {
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, origem, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'desqualificado', 'manual', now())`,
    [base.leadId, base.produtoId],
  );
  await registrar('nome', 'Marina');
  await registrar('moradia', 'aluguel');
  await registrar('renda', 'ate_4000');
  assert.deepEqual(await qualificacao(), { status: 'desqualificado', origem: 'manual' });
});

test('com três objetivos respondidos, a conversa passa a ser real', async () => {
  await registrar('nome', 'Marina');
  await registrar('moradia', 'aluguel');
  assert.equal((await conversa()).conversaReal, false);
  await registrar('renda', 'ate_4000');
  assert.equal((await conversa()).conversaReal, true);
});
