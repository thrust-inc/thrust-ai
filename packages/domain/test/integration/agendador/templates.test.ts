// Sincronização da tabela Templates com a lista que a Meta devolve para a conta (WABA).
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarDb, relogioFixo, sincronizarTemplates, type TemplateDaMeta } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-11-30T15:00:00Z');
const WABA = 'waba-1';
let relogio: ReturnType<typeof relogioFixo>;
let waAccountId: string;

const conta = async (wabaId: string, phoneNumberId: string): Promise<string> =>
  (
    await pool.query(
      `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
      [wabaId, phoneNumberId],
    )
  ).rows[0].id;
const linhas = async (conta = waAccountId) =>
  (
    await pool.query(
      `SELECT nome, idioma, categoria, corpo, variaveis, "statusAprovacao", finalidade FROM "Templates" WHERE "waAccountId" = $1 ORDER BY nome`,
      [conta],
    )
  ).rows;

const CONFIRMACAO: TemplateDaMeta = {
  nome: 'visita_confirmacao',
  idioma: 'pt_BR',
  categoria: 'UTILITY',
  status: 'APPROVED',
  corpo: 'Olá, {{nome}}! Você confirma a visita ao {{produto}}?',
};
const VERIFICACAO: TemplateDaMeta = {
  nome: 'visita_verificacao_1_v2',
  idioma: 'pt_BR',
  categoria: 'UTILITY',
  status: 'PENDING',
  corpo: 'Oi, {{nome}}! A visita aconteceu?',
};

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(T0);
  waAccountId = await conta(WABA, 'numero-1');
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

test('grava os templates da Meta, com finalidade pelo nome, variáveis pelo corpo e status traduzido', async () => {
  await sincronizarTemplates(db, WABA, [CONFIRMACAO, VERIFICACAO], relogio);
  assert.deepEqual(await linhas(), [
    {
      nome: 'visita_confirmacao',
      idioma: 'pt_BR',
      categoria: 'UTILITY',
      corpo: CONFIRMACAO.corpo,
      variaveis: ['nome', 'produto'],
      statusAprovacao: 'aprovado',
      finalidade: 'confirmacao',
    },
    {
      nome: 'visita_verificacao_1_v2',
      idioma: 'pt_BR',
      categoria: 'UTILITY',
      corpo: VERIFICACAO.corpo,
      variaveis: ['nome'],
      statusAprovacao: 'pendente',
      finalidade: 'verificacao_1',
    },
  ]);
});

test('rodar de novo atualiza status, categoria e texto, sem duplicar', async () => {
  await sincronizarTemplates(db, WABA, [CONFIRMACAO, VERIFICACAO], relogio);
  const antes = (await pool.query(`SELECT id FROM "Templates" ORDER BY nome`)).rows;
  await sincronizarTemplates(
    db,
    WABA,
    [
      CONFIRMACAO,
      { ...VERIFICACAO, status: 'APPROVED', categoria: 'MARKETING', corpo: 'Oi, {{nome}}! Foi ao {{produto}}?' },
    ],
    relogio,
  );
  assert.deepEqual((await pool.query(`SELECT id FROM "Templates" ORDER BY nome`)).rows, antes);
  const [, v] = await linhas();
  assert.equal(v.statusAprovacao, 'aprovado');
  assert.equal(v.categoria, 'MARKETING');
  assert.equal(v.corpo, 'Oi, {{nome}}! Foi ao {{produto}}?');
  assert.deepEqual(v.variaveis, ['nome', 'produto']);
});

test('template fora da convenção de nome entra com finalidade outra', async () => {
  await sincronizarTemplates(db, WABA, [{ ...CONFIRMACAO, nome: 'boas_vindas' }], relogio);
  assert.equal((await linhas())[0].finalidade, 'outra');
});

test('template que saiu da Meta fica como removido, e a linha continua', async () => {
  await sincronizarTemplates(db, WABA, [CONFIRMACAO, VERIFICACAO], relogio);
  await sincronizarTemplates(db, WABA, [VERIFICACAO], relogio);
  assert.deepEqual(
    (await linhas()).map((t) => [t.nome, t.statusAprovacao]),
    [
      ['visita_confirmacao', 'removido'],
      ['visita_verificacao_1_v2', 'pendente'],
    ],
  );
  // Voltou a existir na Meta: volta a valer.
  await sincronizarTemplates(db, WABA, [CONFIRMACAO, VERIFICACAO], relogio);
  assert.equal((await linhas())[0].statusAprovacao, 'aprovado');
});

test('o mesmo nome em outro idioma é outra linha', async () => {
  await sincronizarTemplates(db, WABA, [CONFIRMACAO, { ...CONFIRMACAO, idioma: 'en_US', status: 'PENDING' }], relogio);
  assert.deepEqual((await linhas()).map((t) => [t.idioma, t.statusAprovacao]).sort(), [
    ['en_US', 'pendente'],
    ['pt_BR', 'aprovado'],
  ]);
});

test('vale para todos os números da conta, e não mexe em outra conta', async () => {
  const outroNumero = await conta(WABA, 'numero-2');
  const outraConta = await conta('waba-2', 'numero-3');
  await sincronizarTemplates(db, 'waba-2', [VERIFICACAO], relogio);
  await sincronizarTemplates(db, WABA, [CONFIRMACAO], relogio);
  assert.deepEqual(
    (await linhas(outroNumero)).map((t) => t.nome),
    ['visita_confirmacao'],
  );
  assert.deepEqual(
    (await linhas(outraConta)).map((t) => [t.nome, t.statusAprovacao]),
    [['visita_verificacao_1_v2', 'pendente']],
  );
});

test('template sem corpo de texto entra sem corpo e sem variáveis', async () => {
  await sincronizarTemplates(db, WABA, [{ ...CONFIRMACAO, corpo: null }], relogio);
  const [t] = await linhas();
  assert.equal(t.corpo, null);
  assert.deepEqual(t.variaveis, []);
});
