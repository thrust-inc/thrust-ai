// O painel do lead no CHAT: os dados que ele deu, a qualificação em cada produto e a visita marcada.
// Cada tenant vê só a qualificação e a visita dos produtos dele.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, MODELOS_DE_TESTE as modelos } from '../conversa.ts';
import { ctxAdmin, inserirLeadComConversa, inserirProduto, inserirVisita } from './apoio.ts';
import { criarDb, obterLeadDaConversa, relogioFixo, type CtxUsuario } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const relogio = relogioFixo(T0);
let canal: Awaited<ReturnType<typeof criarCanal>>;
let ctx: CtxUsuario;
let leadId: string;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  ctx = await ctxAdmin(db, relogio);
  ({ leadId, conversaId } = await inserirLeadComConversa(pool, canal.waAccountId, '5511900000000', 'Marina'));
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function qualificar(produtoId: string, campos: Record<string, unknown>) {
  const colunas = Object.keys(campos);
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", "updatedAt", ${colunas.map((c) => `"${c}"`).join(', ')})
     VALUES (gen_random_uuid(), $1, $2, now(), ${colunas.map((_, i) => `$${i + 3}`).join(', ')})`,
    [leadId, produtoId, ...Object.values(campos)],
  );
}

test('sem nada registrado, o painel vem vazio', async () => {
  assert.deepEqual(await obterLeadDaConversa(db, ctx, conversaId, modelos), {
    situacao: { status: 'ativa', qualificado: false, passagem: null },
    respostas: null,
    dados: null,
    qualificacoes: [],
    visitas: [],
  });
});

test('traz os dados do lead, a qualificação com a persona e a tipologia pelo nome, e a visita agendada', async () => {
  await pool.query(
    `INSERT INTO "DadosLead" (id, "leadId", finalidade, regioes, renda, "rendaRecusada", "prazoMeses", "possuiImovel", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'morar', '{Pinheiros,Lapa}', 8500.50, false, 360, false, now())`,
    [leadId],
  );
  const persona = (
    await pool.query(
      `INSERT INTO "PerfisComprador" (id, "produtoId", codigo, nome, "updatedAt")
       VALUES (gen_random_uuid(), $1, 'familia', 'Família em crescimento', now()) RETURNING id`,
      [canal.produtoId],
    )
  ).rows[0].id;
  await pool.query(
    `INSERT INTO "Tipologias" (id, "produtoId", codigo, nome, dormitorios, "updatedAt")
     VALUES (gen_random_uuid(), $1, '2d', '2 dormitórios com varanda', 2, now())`,
    [canal.produtoId],
  );
  await qualificar(canal.produtoId, {
    status: 'qualificado',
    perfilCompradorId: persona,
    nivelIntencao: 'alto',
    tipologiaInteresse: '2d',
    resumo: 'Casal com um filho, quer sair do aluguel.',
    objecoes: JSON.stringify(['condomínio alto']),
    pontosVerificar: ['FGTS'],
    origem: 'agente',
  });
  await inserirVisita(pool, { leadId, conversaId, produtoId: canal.produtoId, dataHora: T0 });
  await inserirVisita(pool, { leadId, conversaId, produtoId: canal.produtoId, dataHora: T0, status: 'cancelada' });

  const painel = await obterLeadDaConversa(db, ctx, conversaId, modelos);
  assert.ok(painel);
  assert.deepEqual(painel.dados, {
    finalidade: 'morar',
    usoPretendido: null,
    paraQuem: null,
    motivacao: null,
    situacaoMoradia: null,
    regioes: ['Pinheiros', 'Lapa'],
    renda: 8500.5,
    rendaMinSm: null,
    rendaMaxSm: null,
    rendaRecusada: false,
    parcela: null,
    prazoMeses: 360,
    formaPagamento: null,
    fgtsOuEntrada: null,
    quemDecideJunto: null,
    financiamento: null,
    possuiImovel: false,
  });
  assert.equal(painel.qualificacoes.length, 1);
  const [q] = painel.qualificacoes;
  assert.deepEqual(
    [q?.status, q?.persona, q?.nivelIntencao, q?.tipologia, q?.resumo, q?.objecoes, q?.pontosVerificar, q?.origem],
    [
      'qualificado',
      'Família em crescimento',
      'alto',
      '2 dormitórios com varanda',
      'Casal com um filho, quer sair do aluguel.',
      ['condomínio alto'],
      ['FGTS'],
      'agente',
    ],
  );
  assert.deepEqual(
    painel.visitas.map((v) => [v.dataHora, v.produto]),
    [[T0, (await pool.query(`SELECT nome FROM "Produtos" WHERE id = $1`, [canal.produtoId])).rows[0].nome]],
  );
});

test('o tenant vê só a qualificação e a visita dos produtos dele, e só da conversa que enxerga', async () => {
  const outroTenant = (
    await pool.query(
      `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Outra', 'incorporadora', now()) RETURNING id`,
    )
  ).rows[0].id;
  const outroProduto = await inserirProduto(pool, outroTenant, 'Outro Produto');
  await qualificar(canal.produtoId, { status: 'em_andamento', resumo: 'do produto do canal' });
  await qualificar(outroProduto, { status: 'desqualificado', resumo: 'do outro tenant' });
  await inserirVisita(pool, { leadId, conversaId, produtoId: outroProduto, dataHora: T0 });

  const daIncorporadora: CtxUsuario = { ...ctx, tenantId: canal.tenantId };
  assert.equal(await obterLeadDaConversa(db, daIncorporadora, conversaId, modelos), null);
  await pool.query(
    `INSERT INTO "AcessosLead" (id, "leadId", "tenantId", motivo, "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'agendou', $3, now())`,
    [leadId, canal.tenantId, canal.produtoId],
  );
  const painel = await obterLeadDaConversa(db, daIncorporadora, conversaId, modelos);
  assert.deepEqual(
    painel?.qualificacoes.map((q) => q.resumo),
    ['do produto do canal'],
  );
  assert.deepEqual(painel?.visitas, []);

  // A equipe da Thrust vê tudo.
  const tudo = await obterLeadDaConversa(db, ctx, conversaId, modelos);
  assert.equal(tudo?.qualificacoes.length, 2);
  assert.equal(tudo?.visitas.length, 1);
});

const responder = (chave: string, valor: string) =>
  pool.query(
    `INSERT INTO "RespostasObjetivo" (id, "conversaId", chave, valor, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`,
    [conversaId, chave, valor],
  );
const passagem = (motivo: string, quando: Date, ator = 'agente') =>
  pool.query(
    `INSERT INTO "Eventos" (id, tipo, entidade, "entidadeId", ator, dados, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), 'handoff', 'Conversas', $1, $2, $3, $4, $4)`,
    [conversaId, ator, JSON.stringify({ motivo }), quando],
  );
const conduzir = () =>
  pool.query(
    `WITH p AS (UPDATE "Produtos" SET "modeloAtendimento" = 'teste', status = 'ativo' WHERE id = $2 RETURNING id)
     UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`,
    [conversaId, canal.produtoId],
  );

test('as respostas vêm na ordem da definição, com o nome curto do objetivo e o rótulo da opção', async () => {
  await conduzir();
  await responder('renda', 'ate_4000');
  await responder('nome', 'Marina');
  await responder('moradia', 'aluguel');
  // O que o formulário anotou fora dos objetivos leva o rótulo do resumo da visita.
  await responder('trabalho', 'CLT');
  await responder('fora_da_definicao', 'x');
  await pool.query(
    `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, formulario, "updatedAt")
     VALUES (gen_random_uuid(), $1, 'entrada', 'lead', 'Respondi o formulário', 'quiz:aprovado', now())`,
    [conversaId],
  );

  const painel = await obterLeadDaConversa(db, ctx, conversaId, modelos);
  assert.deepEqual(painel?.respostas, {
    produto: 'Residencial Teste',
    itens: [
      { chave: 'nome', titulo: 'Nome', resposta: 'Marina' },
      { chave: 'moradia', titulo: 'Moradia', resposta: 'Moro de aluguel' },
      { chave: 'renda', titulo: 'Renda', resposta: 'Até R$ 4.000' },
      { chave: 'trabalho', titulo: 'Trabalho', resposta: 'CLT' },
    ],
    respondidos: 3,
    objetivos: 4,
    formulario: 'aprovado',
  });
});

test('a situação diz com quem a conversa está, se o lead está qualificado e a última passagem, com a descrição da definição', async () => {
  await conduzir();
  await passagem('pediu_pessoa', new Date(T0.getTime() - 3600_000));
  // O formulário não aprovado grava um evento por motivo, no mesmo instante.
  await passagem('imovel_proprio', T0, 'sistema');
  await passagem('formulario', T0, 'sistema');
  await pool.query(`UPDATE "Conversas" SET status = 'com_humano' WHERE id = $1`, [conversaId]);
  await qualificar(canal.produtoId, { status: 'qualificado' });

  const painel = await obterLeadDaConversa(db, ctx, conversaId, modelos);
  assert.equal(painel?.situacao.status, 'com_humano');
  assert.equal(painel?.situacao.qualificado, true);
  assert.deepEqual(painel?.situacao.passagem?.em, T0);
  assert.deepEqual(painel?.situacao.passagem?.motivos.map((m) => m.descricao).sort(), [
    'Já tem imóvel próprio',
    'Não aprovado no formulário',
  ]);
});

test('a incorporadora lê as respostas e a passagem da conversa a que tem acesso', async () => {
  await conduzir();
  await responder('moradia', 'familia');
  await passagem('pediu_pessoa', T0);
  await pool.query(
    `INSERT INTO "AcessosLead" (id, "leadId", "tenantId", motivo, "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'agendou', $3, now())`,
    [leadId, canal.tenantId, canal.produtoId],
  );
  const painel = await obterLeadDaConversa(db, { ...ctx, tenantId: canal.tenantId }, conversaId, modelos);
  assert.deepEqual(painel?.respostas?.itens, [{ chave: 'moradia', titulo: 'Moradia', resposta: 'Moro com a família' }]);
  assert.equal(painel?.situacao.passagem?.motivos[0]?.descricao, 'Pediu para falar com uma pessoa');
});

test('a incorporadora com acesso ao lead não lê as respostas nem o motivo da conversa de produto de outro tenant', async () => {
  await conduzir();
  await responder('moradia', 'familia');
  await passagem('pediu_pessoa', T0);
  const outroTenant = (
    await pool.query(
      `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Outra', 'incorporadora', now()) RETURNING id`,
    )
  ).rows[0].id;
  const outroProduto = await inserirProduto(pool, outroTenant, 'Outro Produto');
  // O acesso veio por outro produto, o dela.
  await pool.query(
    `INSERT INTO "AcessosLead" (id, "leadId", "tenantId", motivo, "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'agendou', $3, now())`,
    [leadId, outroTenant, outroProduto],
  );
  const painel = await obterLeadDaConversa(db, { ...ctx, tenantId: outroTenant }, conversaId, modelos);
  assert.ok(painel);
  assert.equal(painel.respostas, null);
  assert.equal(painel.situacao.passagem, null);
});
