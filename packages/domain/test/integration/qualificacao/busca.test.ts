import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  lerArquivoProduto,
  importarProduto,
  gravarDadosLead,
  buscarProdutos,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const ler = (nome: string) => JSON.parse(readFileSync(urlDoProduto(nome), 'utf8'));
let ids: Record<string, string>;
let leadId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  ids = {};
  // Aurora: Zona Sul, faixa de renda sempre. Mirante: Manaus, prazo até 12 meses. TBV: forçado a rascunho.
  for (const nome of ['ficticio-jardim-aurora.json', 'ficticio-mirante-do-rio.json', 'torre-bela-vista.json']) {
    const a = ler(nome);
    if (nome === 'torre-bela-vista.json') a.produto.status = 'rascunho';
    const c = lerArquivoProduto(a);
    ids[c.produto.codigo] = (await importarProduto(db, c, relogio)).produtoId;
  }
  // Dois clones do Aurora, para passar de 3 produtos compatíveis.
  for (const sufixo of ['b', 'c']) {
    const a = ler('ficticio-jardim-aurora.json');
    a.produto.codigo = `aurora_${sufixo}`;
    a.produto.nome = `Aurora ${sufixo.toUpperCase()}`;
    a.anuncios.lista = [];
    ids[a.produto.codigo] = (await importarProduto(db, lerArquivoProduto(a), relogio)).produtoId;
  }
  leadId = (
    await pool.query(
      `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511', now()) RETURNING id`,
    )
  ).rows[0].id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const tx = <T>(fn: (t: Parameters<Parameters<ReturnType<typeof db.cliente>['$transaction']>[0]>[0]) => Promise<T>) =>
  db.cliente(CTX_AGENTE).$transaction(fn);
const buscar = (p: Omit<Parameters<typeof buscarProdutos>[1], 'leadId'> = {}) =>
  tx((t) => buscarProdutos(t, { leadId, ...p }, relogio));
const nomes = (r: Awaited<ReturnType<typeof buscar>>) => r.produtos.map((p) => p.nome);

test('só produtos ativos, no máximo 3', async () => {
  const r = await buscar();
  assert.equal(r.produtos.length, 3);
  assert.ok(!nomes(r).includes('Torre Bela Vista'), 'rascunho não é indicado');
});

test('só produtos cujos requisitos o lead atende', async () => {
  await tx((t) => gravarDadosLead(t, { leadId, dados: { regioes: ['Zona Oeste'], prazoMeses: 6 } }, relogio));
  assert.deepEqual(nomes(await buscar()), ['Mirante do Rio'], 'os Aurora atendem só a Zona Sul');
});

test('os filtros do modelo valem para a busca, sem ser gravados', async () => {
  assert.deepEqual(nomes(await buscar({ filtros: { regiao: 'Zona Oeste' } })), ['Mirante do Rio']);
  assert.equal((await pool.query(`SELECT 1 FROM "DadosLead"`)).rowCount, 0);
  const r = await buscar({ filtros: { dormitorios: 3 } });
  assert.deepEqual(nomes(r), ['Mirante do Rio'], 'só o Mirante tem 3 dormitórios');
});

test('sem os produtos em que o lead está desqualificado', async () => {
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'desqualificado', now())`,
    [leadId, ids.ficticio_mirante_do_rio],
  );
  const r = await buscar();
  assert.ok(!nomes(r).includes('Mirante do Rio'));
});

test('o produto ativo da conversa fica de fora', async () => {
  const r = await buscar({ excluirProdutoId: ids.ficticio_jardim_aurora });
  assert.ok(!nomes(r).includes('Jardim Aurora'));
});

test('o resumo traz o que o agente oferece, sem código de categoria', async () => {
  const r = await buscar({ filtros: { regiao: 'Zona Oeste' } });
  const [p] = r.produtos;
  assert.equal(p!.id, ids.ficticio_mirante_do_rio);
  assert.equal(p!.cidade, 'Manaus');
  assert.match(p!.precoAPartirDe ?? '', /450\.000/);
  assert.deepEqual(p!.tipologias, ['Studio', '3 suítes com vista para o rio']);
  assert.equal(p!.compativel, false, 'faltam objetivo, forma de pagamento e prazo');
  assert.doesNotMatch(JSON.stringify(r), /LIVRE/);
});
