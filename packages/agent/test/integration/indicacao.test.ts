// Indicação entre produtos (A37) nas tools do agente: a trava na troca de produto, a busca e a
// marcação para a equipe. A Alameda Alfa não indica (nenhum); o Jardim Aurora e o Mirante do Rio
// indicam e são indicados (todos).
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../../../domain/test/integration/banco.ts';
import { criarCanal, receberTexto, conversaDoLead } from '../../../domain/test/integration/conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  lerArquivoProduto,
  importarProduto,
  type TurnoEmCurso,
} from '@thrust/domain';
import { rodarAgente, modeloRoteirizado } from '../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-11-30T15:00:00Z');
const USO = { tokensEntrada: 10, tokensSaida: 5, tokensCacheLido: 0, tokensCacheGravado: 0 };
const ler = (nome: string) =>
  JSON.parse(readFileSync(new URL(`../../../domain/test/catalogo/ficticio-${nome}.json`, import.meta.url), 'utf8'));
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let leadId: string;
let aurora: string;
let mirante: string;
let alameda: string;
let turno: TurnoEmCurso;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  const canal = await criarCanal(pool);
  await pool.query(`UPDATE "Produtos" SET status = 'rascunho' WHERE id = $1`, [canal.produtoId]);
  relogio = relogioFixo(T0);
  aurora = (await importarProduto(db, lerArquivoProduto(ler('jardim-aurora')), relogio)).produtoId;
  mirante = (await importarProduto(db, lerArquivoProduto(ler('mirante-do-rio')), relogio)).produtoId;
  const arquivo = ler('jardim-aurora');
  Object.assign(arquivo.produto, { codigo: 'alameda_alfa', nome: 'Alameda Alfa', indicacao: 'nenhum' });
  arquivo.anuncios.lista = [{ sourceId: 'ad-alameda' }];
  alameda = (await importarProduto(db, lerArquivoProduto(arquivo), relogio)).produtoId;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** O lead chega pelo anúncio do produto, que vira a origem e o produto ativo da conversa. */
async function chegarPor(sourceId: 'ad-alameda' | 'ficticio-aurora-03') {
  await receberTexto(db, relogio, 'oi, vi o anúncio', { referral: { sourceId } });
  const c = await conversaDoLead(pool);
  conversaId = c.id;
  leadId = c.leadId;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
}
async function chamar(nome: string, argumentos: Record<string, unknown>) {
  const modelo = modeloRoteirizado([[{ nome, argumentos }], []], { nome: 'modelo-falso', uso: USO });
  await rodarAgente({ db, modelo, relogio }, turno);
  const { rows } = await pool.query(`SELECT result FROM "ToolCalls" WHERE "turnId" = $1 AND tool = $2`, [
    turno.turnId,
    nome,
  ]);
  return rows[0]?.result;
}
const marcacoes = async () =>
  (await pool.query(`SELECT tipo::text, payload FROM "Notificacoes" WHERE tipo = 'indicacao_pendente'`)).rows;
const qualificacoesEm = async (produtoId: string) =>
  (await pool.query(`SELECT 1 FROM "Qualificacoes" WHERE "leadId" = $1 AND "produtoId" = $2`, [leadId, produtoId]))
    .rowCount;

const COM_PRODUTO_ID: [string, Record<string, unknown>][] = [
  ['registrarQualificacao', { finalidade: 'morar' }],
  ['agendarVisita', { horario: '2026-12-03T10:00:00-03:00', nomeCompleto: 'Ana Souza' }],
  ['consultarProduto', { tema: 'lazer' }],
  ['consultarProduto', { planta: 'Studio' }],
  ['obterJanelaVisitas', {}],
  ['marcarQualificado', { interesse: 'real', sinais: ['prazo', 'recursos'] }],
  ['definirPerfilComprador', { perfil: 'primeiro_imovel' }],
];

for (const [tool, args] of COM_PRODUTO_ID) {
  test(`${tool} (${Object.keys(args).join(', ') || 'sem argumentos'}) recusa o produtoId que a trava não permite`, async () => {
    await chegarPor('ad-alameda');
    const r = await chamar(tool, { ...args, produtoId: mirante });
    assert.equal(r.ok, false);
    assert.equal(r.codigo, 'indicacao_nao_permitida');
    assert.ok(r.orientacao);
    // A recusa não deixa rastro: nem qualificação no produto, que abriria a exceção da trava,
    // nem troca do produto ativo.
    assert.equal(await qualificacoesEm(mirante), 0);
    assert.equal((await conversaDoLead(pool)).produtoAtivoId, alameda);
  });
}

test('as mesmas tools sem produtoId seguem valendo no produto de origem', async () => {
  await chegarPor('ad-alameda');
  const r = await chamar('registrarQualificacao', { finalidade: 'morar' });
  assert.equal(r.ok, true);
  assert.equal(await qualificacoesEm(alameda), 1);
});

test('o produto ativo da conversa não passa pela trava: a equipe pode ter levado o lead para ele', async () => {
  await receberTexto(db, relogio, 'oi, vi o anúncio', { referral: { sourceId: 'ad-alameda' } });
  // A equipe troca o produto da conversa pelo painel. A origem continua a Alameda, que não indica.
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $1`, [mirante]);
  const c = await conversaDoLead(pool);
  conversaId = c.id;
  leadId = c.leadId;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };

  const r = await chamar('registrarQualificacao', { prazoMeses: 6 });
  assert.equal(r.ok, true);
  assert.equal(await qualificacoesEm(mirante), 1);
  // Outro produto continua barrado pela regra da origem.
  assert.equal((await conversaDoLead(pool)).produtoOrigemId, alameda);
});

test('produto em que o lead já tem qualificação é aceito, mesmo com a origem nenhum', async () => {
  await chegarPor('ad-alameda');
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now())`,
    [leadId, mirante],
  );
  const r = await chamar('registrarQualificacao', { produtoId: mirante, prazoMeses: 6 });
  assert.equal(r.ok, true);
  assert.equal((await conversaDoLead(pool)).produtoAtivoId, mirante);
});

test('com a origem todos, a troca de produto continua valendo, e a origem não muda', async () => {
  await chegarPor('ficticio-aurora-03');
  const r = await chamar('registrarQualificacao', { produtoId: mirante, prazoMeses: 6 });
  assert.equal(r.ok, true);
  const c = await conversaDoLead(pool);
  assert.equal(c.produtoAtivoId, mirante);
  assert.equal(c.produtoOrigemId, aurora);
});

test('buscarProdutos com a origem nenhum: indicacao_nao_permitida, e o lead fica marcado para a equipe', async () => {
  await chegarPor('ad-alameda');
  const r = await chamar('buscarProdutos', {});
  assert.equal(r.codigo, 'indicacao_nao_permitida');
  assert.match(r.orientacao, /equipe/);
  assert.deepEqual(await marcacoes(), [
    { tipo: 'indicacao_pendente', payload: { motivo: 'pediu_outro_produto', produtoOrigemId: alameda } },
  ]);
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

test('buscarProdutos com a origem todos devolve os produtos que a regra permite', async () => {
  await chegarPor('ficticio-aurora-03');
  const r = await chamar('buscarProdutos', {});
  assert.deepEqual(
    r.produtos.map((p: { nome: string }) => p.nome),
    ['Mirante do Rio'],
  );
  assert.deepEqual(await marcacoes(), []);
});

test('desqualificação sem produto a indicar: a marcação é gravada sem a busca, e a tool orienta o agente', async () => {
  await chegarPor('ad-alameda');
  const r = await chamar('registrarQualificacao', { regioes: ['Zona Norte'] });
  assert.equal(r.ok, true);
  assert.equal(r.status, 'desqualificado');
  assert.equal(r.semProdutoAIndicar, true);
  assert.match(r.orientacao, /equipe/);
  assert.deepEqual(await marcacoes(), [
    { tipo: 'indicacao_pendente', payload: { motivo: 'produto_nao_serve', produtoOrigemId: alameda } },
  ]);
});

test('desqualificação gravada numa chamada que a ficha recusa: o lead é marcado mesmo assim', async () => {
  await chegarPor('ad-alameda');
  // Os dados do lead são gravados e ele fica desqualificado, mas a tipologia não existe e a tool
  // devolve erro. Na chamada seguinte ele já está desqualificado: a marcação tem de sair nesta.
  const r = await chamar('registrarQualificacao', { regioes: ['Zona Norte'], tipologiaInteresse: 'Cobertura' });
  assert.equal(r.codigo, 'parametro_invalido');
  assert.deepEqual(await marcacoes(), [
    { tipo: 'indicacao_pendente', payload: { motivo: 'produto_nao_serve', produtoOrigemId: alameda } },
  ]);
});

test('desqualificação com produto a indicar: sem marcação, e o agente segue para a busca', async () => {
  await chegarPor('ficticio-aurora-03');
  const r = await chamar('registrarQualificacao', { regioes: ['Zona Norte'] });
  assert.equal(r.status, 'desqualificado');
  assert.ok(!('semProdutoAIndicar' in r));
  assert.deepEqual(await marcacoes(), []);
});

test('o lead que já estava desqualificado não é marcado de novo a cada dado que informa', async () => {
  await chegarPor('ad-alameda');
  await chamar('registrarQualificacao', { regioes: ['Zona Norte'] });
  await pool.query(`UPDATE "Notificacoes" SET "vistaEm" = now()`);
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'pretendo comprar em 6 meses');
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
  const r = await chamar('registrarQualificacao', { prazoMeses: 6 });
  assert.equal(r.status, 'desqualificado');
  assert.equal((await marcacoes()).length, 1, 'a marcação é da passagem para desqualificado');
});
