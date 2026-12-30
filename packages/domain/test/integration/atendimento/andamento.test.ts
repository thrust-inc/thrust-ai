import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  lerDefinicaoModelo,
  lerModelosDeAtendimento,
  registrarResposta,
  andamentoDaConversa,
  conferirModelosDosProdutos,
  modeloDaConversa,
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
    pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = $2, status = 'ativo' WHERE id = $1`, [produtoId, modelo]),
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

test('o modelo da conversa é o do produto ativo, e só de produto ativo no catálogo', async () => {
  const ler = () => modeloDaConversa(db.cliente(CTX_AGENTE), conversaId, modelos);
  await ativar('teste');
  const m = await ler();
  assert.equal(m?.produtoId, produtoId);
  assert.equal(m?.modelo.definicao.codigo, 'teste');
  await pool.query(`UPDATE "Produtos" SET status = 'pausado' WHERE id = $1`, [produtoId]);
  assert.equal(await ler(), null);
});

test('sem produto ativo na conversa, vale o produto do anúncio pelo qual o lead chegou', async () => {
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste', status = 'ativo' WHERE id = $1`, [produtoId]);
  const anuncio = await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), 'ad-1', $1, now()) RETURNING id`,
    [produtoId],
  );
  const atribuicao = await pool.query(
    `INSERT INTO "AtribuicoesAnuncio" (id, "conversaId", "anuncioId", "sourceId", "dataReferral", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'ad-1', now(), now()) RETURNING id`,
    [conversaId, anuncio.rows[0].id],
  );
  await pool.query(`UPDATE "Conversas" SET "atribuicaoAtivaId" = $2 WHERE id = $1`, [
    conversaId,
    atribuicao.rows[0].id,
  ]);
  assert.equal((await andamento())?.objetivoDaVez?.chave, 'nome');
});

test('as opções que a definição pede ao produto são as faixas de renda do produto da conversa', async () => {
  const arquivo = JSON.parse(
    readFileSync(new URL('../../unit/atendimento/modelos/teste.json', import.meta.url), 'utf8'),
  );
  arquivo.passagens.push({ motivo: 'renda_acima_do_teto', descricao: 'Renda acima do teto' });
  delete arquivo.objetivos[2].opcoes;
  arquivo.objetivos[2].opcoesDoProduto = { fonte: 'faixasRenda', passagem: 'renda_acima_do_teto' };
  const comFaixas = new Map([['teste', { definicao: lerDefinicaoModelo(arquivo), versao: 'teste@0000000' }]]);
  await ativar('teste');
  await pool.query(`UPDATE "Produtos" SET "faixasRenda" = $2 WHERE id = $1`, [
    produtoId,
    JSON.stringify([
      { codigo: 'ate_2500', rotuloCliente: 'Até R$ 2.500', deSm: null, ateSm: null, deReais: 0, ateReais: 2500 },
      { codigo: 'acima_9000', rotuloCliente: 'Acima de R$ 9.000', deSm: null, ateSm: null, levaAoEspecialista: true },
    ]),
  ]);
  const m = await modeloDaConversa(db.cliente(CTX_AGENTE), conversaId, comFaixas);
  assert.deepEqual(m?.modelo.definicao.objetivos[2]!.opcoes, [
    { valor: 'ate_2500', rotulo: 'Até R$ 2.500', passagem: null },
    { valor: 'acima_9000', rotulo: 'Acima de R$ 9.000', passagem: 'renda_acima_do_teto' },
  ]);
  await responder('renda', 'acima_9000');
  const a = await andamentoDaConversa(db.cliente(CTX_AGENTE), conversaId, comFaixas);
  assert.equal(a?.passagem?.motivo, 'renda_acima_do_teto');
});

test('na subida, produto ativo que aponta para um modelo que não existe é recusado pelo nome', async () => {
  await ativar('teste');
  await conferirModelosDosProdutos(db.cliente(), modelos);
  await ativar('nao_existe');
  await assert.rejects(
    conferirModelosDosProdutos(db.cliente(), modelos),
    /modelo de atendimento que não existe: .*"nao_existe"/,
  );
  // Produto que não está ativo não impede a subida.
  await pool.query(`UPDATE "Produtos" SET status = 'pausado' WHERE id = $1`, [produtoId]);
  await conferirModelosDosProdutos(db.cliente(), modelos);
});

test('na subida, o produto ativo sem o que a definição pede a ele também é recusado', async () => {
  const arquivo = JSON.parse(
    readFileSync(new URL('../../unit/atendimento/modelos/teste.json', import.meta.url), 'utf8'),
  );
  delete arquivo.objetivos[2].opcoes;
  arquivo.objetivos[2].opcoesDoProduto = { fonte: 'faixasRenda' };
  const comFaixas = new Map([['teste', { definicao: lerDefinicaoModelo(arquivo), versao: 'teste@0000000' }]]);
  await ativar('teste');
  await assert.rejects(conferirModelosDosProdutos(db.cliente(), comFaixas), /o produto não tem faixas de renda/);
});
