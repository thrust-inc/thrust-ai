import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  lerModelosDeAtendimento,
  registrarResposta,
  andamentoDaConversa,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-21T12:00:00Z'));
const modelos = lerModelosDeAtendimento(new URL('../../unit/atendimento/modelos/', import.meta.url));
let conversaId: string;
let produtoId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  ({ conversaId, produtoId } = await criarBase(pool));
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const ativar = (modelo: string | null) =>
  Promise.all([
    pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = $2 WHERE id = $1`, [produtoId, modelo]),
    pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, produtoId]),
  ]);
const responder = (chave: string, valor: string) =>
  db.cliente(CTX_AGENTE).$transaction((tx) => registrarResposta(tx, { conversaId, chave, valor }, relogio));
const andamento = () => andamentoDaConversa(db.cliente(CTX_AGENTE), conversaId, modelos);

test('conversa sem produto ativo, ou de produto sem modelo, não tem andamento: segue o atendimento de hoje', async () => {
  assert.equal(await andamento(), null);
  await ativar(null);
  assert.equal(await andamento(), null);
});

test('a conversa do produto com modelo segue a definição dele, com a versão do arquivo', async () => {
  await ativar('teste');
  const a = await andamento();
  assert.equal(a?.modelo, 'teste');
  assert.equal(a?.versao, modelos.get('teste')!.versao);
  assert.equal(a?.objetivoDaVez?.chave, 'nome');
  assert.deepEqual(a?.ferramentas, ['responder', 'transferirParaHumano']);
});

test('o andamento sai das respostas gravadas, inclusive da que o lead adiantou', async () => {
  await ativar('teste');
  await responder('renda', 'ate_4000');
  await responder('nome', 'Marina');
  const a = await andamento();
  assert.equal(a?.objetivoDaVez?.chave, 'moradia');
  assert.equal(a?.proximo?.chave, 'convite');
  assert.deepEqual(a?.pendentes, ['moradia', 'convite']);
  assert.deepEqual(a?.ferramentas, ['responder', 'consultarProduto', 'transferirParaHumano']);
});

test('produto que aponta para um modelo que não existe é erro, e não atendimento sem modelo', async () => {
  await ativar('nao_existe');
  await assert.rejects(andamento(), /modelo de atendimento "nao_existe" não encontrado/);
});
