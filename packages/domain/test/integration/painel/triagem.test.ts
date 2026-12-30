// A48: as abas Conversas e Triagem dividem as conversas, sem sobra nem repetição.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal } from '../conversa.ts';
import { ctxAdmin, inserirLeadComConversa, inserirVisita } from './apoio.ts';
import {
  assumirConversa,
  criarDb,
  contarTriagem,
  CONVERSAS_POR_PAGINA,
  ESTADOS_TRIAGEM,
  devolverAoAgente,
  listarConversas,
  listarTriagem,
  relogioFixo,
  type CtxUsuario,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const relogio = relogioFixo(T0);
let canal: Awaited<ReturnType<typeof criarCanal>>;
let ctx: CtxUsuario;
let seq = 0;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  ctx = await ctxAdmin(db, relogio);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** Conversa com a última mensagem do lead `minutos` depois de T0; sem ela, ele só reagiu. */
async function conversa(nome: string, minutos: number | null = 0) {
  const c = await inserirLeadComConversa(pool, canal.waAccountId, String(5511900000000 + seq++), nome);
  if (minutos !== null) {
    await pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
      c.conversaId,
      new Date(T0.getTime() + minutos * 60_000),
    ]);
  }
  return c;
}
const nomes = (lista: { lead: { nome: string | null } }[]) => lista.map((c) => c.lead.nome);
const naConversas = async () => nomes(await listarConversas(db, ctx, relogio)).sort();
const naTriagem = async (pagina?: number) => nomes((await listarTriagem(db, ctx, relogio, pagina)).conversas);

test('cada conversa aparece em uma aba só', async () => {
  await conversa('Só cumprimentou');
  const real = await conversa('Real');
  await pool.query(`UPDATE "Conversas" SET "dataConversaReal" = now(), "conversaReal" = false WHERE id = $1`, [
    real.conversaId,
  ]);
  const passou = await conversa('Assumida e devolvida');
  assert.ok((await assumirConversa(db, ctx, passou.conversaId, relogio)).ok);
  assert.ok((await devolverAoAgente(db, ctx, passou.conversaId, relogio)).ok);
  const visita = await conversa('Visita cancelada');
  await inserirVisita(pool, { ...visita, produtoId: canal.produtoId, dataHora: T0, status: 'cancelada' });

  assert.deepEqual(await naConversas(), ['Assumida e devolvida', 'Real', 'Visita cancelada']);
  assert.deepEqual(await naTriagem(), ['Só cumprimentou']);
});

test('a conversa com a equipe fica em Conversas mesmo sem a data, gravada pela versão anterior no deploy', async () => {
  const c = await conversa('Marina');
  await pool.query(`UPDATE "Conversas" SET status = 'com_humano' WHERE id = $1`, [c.conversaId]);
  assert.deepEqual(await naConversas(), ['Marina']);
  assert.deepEqual(await naTriagem(), []);
});

test('assumir uma conversa da Triagem a leva para Conversas', async () => {
  const c = await conversa('Marina');
  assert.deepEqual(await naTriagem(), ['Marina']);
  assert.ok((await assumirConversa(db, ctx, c.conversaId, relogio)).ok);
  assert.deepEqual(await naTriagem(), []);
  assert.deepEqual(await naConversas(), ['Marina']);
});

test('a Triagem vem da mais recente para a mais antiga, com quem só reagiu no fim', async () => {
  await conversa('Antiga', 1);
  await conversa('Só reagiu', null);
  await conversa('Recente', 5);
  assert.deepEqual(await naTriagem(), ['Recente', 'Antiga', 'Só reagiu']);
});

test('a Triagem é paginada, com o total, e página fora do intervalo vira a mais próxima', async () => {
  const total = CONVERSAS_POR_PAGINA + 2;
  for (let i = 0; i < total; i++) await conversa(`Lead ${i}`, i);
  const primeira = await listarTriagem(db, ctx, relogio);
  assert.deepEqual([primeira.pagina, primeira.paginas, primeira.total], [1, 2, total]);
  assert.equal(primeira.conversas.length, CONVERSAS_POR_PAGINA);
  assert.equal(primeira.conversas[0]?.lead.nome, `Lead ${total - 1}`);
  assert.deepEqual(await naTriagem(2), ['Lead 1', 'Lead 0']);
  for (const [pedida, devolvida] of [
    [99, 2],
    [0, 1],
    [-3, 1],
    [NaN, 1],
    [1.5, 1],
  ] as const) {
    assert.equal((await listarTriagem(db, ctx, relogio, pedida)).pagina, devolvida, String(pedida));
  }
});

test('a Triagem está em andamento enquanto a janela do lead está aberta, e o filtro e a contagem saem do banco', async () => {
  const HORA = 60;
  await conversa('Agora', 0);
  await conversa('Há 23 horas', -23 * HORA);
  await conversa('Há 24 horas', -24 * HORA);
  await conversa('Há 3 dias', -72 * HORA);
  await conversa('Só reagiu', null);

  const todas = await listarTriagem(db, ctx, relogio);
  assert.deepEqual(
    todas.conversas.map((c) => [c.lead.nome, c.triagem]),
    [
      ['Agora', 'em_andamento'],
      ['Há 23 horas', 'em_andamento'],
      ['Há 24 horas', 'parada'],
      ['Há 3 dias', 'parada'],
      ['Só reagiu', 'parada'],
    ],
  );
  const contagem = { em_andamento: 2, parada: 3 };
  assert.deepEqual(todas.contagem, contagem);
  assert.deepEqual(await contarTriagem(db, ctx, relogio), contagem);
  for (const estado of ESTADOS_TRIAGEM) {
    const r = await listarTriagem(db, ctx, relogio, 1, [estado]);
    assert.deepEqual([r.total, r.conversas.length], [contagem[estado], contagem[estado]], estado);
    assert.ok(r.conversas.every((c) => c.triagem === estado));
    assert.deepEqual(r.contagem, contagem, 'a contagem é de todos os estados, com qualquer filtro');
  }
});

test('cada conversa da Triagem diz quantos objetivos o lead já respondeu', async () => {
  const c = await conversa('Respondeu duas');
  await conversa('Não respondeu', -5);
  for (const chave of ['nome', 'moradia']) {
    await pool.query(
      `INSERT INTO "RespostasObjetivo" (id, "conversaId", chave, valor, "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'x', now())`,
      [c.conversaId, chave],
    );
  }
  assert.deepEqual(
    (await listarTriagem(db, ctx, relogio)).conversas.map((x) => [x.lead.nome, x.respostas]),
    [
      ['Respondeu duas', 2],
      ['Não respondeu', 0],
    ],
  );
});

test('o nome na lista é o completo, depois o preferido e depois o do perfil (A46)', async () => {
  const c = await conversa('🏠 Loja');
  const nomeNaLista = async () => (await naTriagem())[0];
  assert.equal(await nomeNaLista(), '🏠 Loja');
  await pool.query(`UPDATE "Leads" SET "nomePreferido" = 'Ju' WHERE id = $1`, [c.leadId]);
  assert.equal(await nomeNaLista(), 'Ju');
  await pool.query(`UPDATE "Leads" SET "nomeCompleto" = 'Juliana Alves' WHERE id = $1`, [c.leadId]);
  assert.equal(await nomeNaLista(), 'Juliana Alves');
});

test('sem nenhuma conversa, a Triagem tem uma página vazia', async () => {
  assert.deepEqual(await listarTriagem(db, ctx, relogio), {
    conversas: [],
    pagina: 1,
    paginas: 1,
    total: 0,
    contagem: { em_andamento: 0, parada: 0 },
  });
});

test('a Triagem segue o acesso do tenant, como a lista de Conversas', async () => {
  const c = await conversa('Marina');
  const daIncorporadora: CtxUsuario = { ...ctx, tenantId: canal.tenantId };
  assert.equal((await listarTriagem(db, daIncorporadora, relogio)).total, 0);
  await pool.query(
    `INSERT INTO "AcessosLead" (id, "leadId", "tenantId", motivo, "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'agendou', $3, now())`,
    [c.leadId, canal.tenantId, canal.produtoId],
  );
  assert.equal((await listarTriagem(db, daIncorporadora, relogio)).total, 1);
});
