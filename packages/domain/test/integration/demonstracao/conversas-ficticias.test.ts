// Conversas fictícias do preview: enchem as abas e listas do painel para testar o frontend, todas no
// número do simulador, e ficam paradas: o agendador não age sobre elas até o lead escrever.
import { readFileSync } from 'node:fs';
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { urlDoProduto } from '../../catalogo.ts';
import { ctxAdmin } from '../painel/apoio.ts';
import {
  CONVERSAS_POR_PAGINA,
  PREFIXO_TELEFONE_FICTICIO,
  criarDb,
  executarAgendador,
  executarManutencao,
  lerArquivoProduto,
  listarConversas,
  listarIndicacoesPendentes,
  listarLeadsQualificados,
  listarTriagem,
  listarVisitas,
  obterConversa,
  obterLeadDaConversa,
  relogioFixo,
  semearConversasFicticias,
  type CtxUsuario,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-16T15:00:00Z');
const relogio = relogioFixo(T0);
const DIA = 24 * 3600_000;
const ESTADOS_TRIAGEM = ['chegou', 'aguardando_resposta', 'aguardando_nome', 'parou', 'sem_conversa'] as const;
const cargas = ['ficticio-jardim-aurora.json', 'ficticio-mirante-do-rio.json', 'ficticio-bosque-aurora.json'].map(
  (nome) => lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto(nome), 'utf8'))),
);
let ctx: CtxUsuario;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  ctx = await ctxAdmin(db, relogio);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const contar = async (tabela: string) => Number((await pool.query(`SELECT count(*) FROM "${tabela}"`)).rows[0].count);

test('a Triagem tem conversas em todos os estados e mais de uma página', async () => {
  await semearConversasFicticias(db, cargas, relogio);
  const pagina = await listarTriagem(db, ctx, relogio, 1);
  for (const estado of ESTADOS_TRIAGEM) assert.ok(pagina.contagem[estado] > 0, `sem conversa em ${estado}`);
  const total = Object.values(pagina.contagem).reduce((a, b) => a + b, 0);
  assert.ok(total > CONVERSAS_POR_PAGINA, `só ${total} conversas na Triagem`);
});

test('Conversas tem a da equipe esperando resposta, com aviso, a real, a encerrada e a que voltou para a Triagem', async () => {
  await semearConversasFicticias(db, cargas, relogio);
  const lista = await listarConversas(db, ctx, relogio);
  assert.ok(lista.some((c) => c.status === 'com_humano' && c.aguardandoResposta));
  assert.ok(lista.some((c) => c.avisosNaoVistos > 0));
  assert.ok(lista.some((c) => c.status === 'ativa' && c.conversaReal && c.janelaAberta));
  assert.ok(lista.some((c) => c.status === 'ativa' && !c.janelaAberta));
  assert.ok(lista.some((c) => c.status === 'encerrada'));
  const devolvidas = await pool.query(`SELECT id FROM "Conversas" WHERE "dataEnvioTriagem" IS NOT NULL`);
  assert.ok(devolvidas.rowCount! > 0);
  assert.ok(lista.every((c) => !devolvidas.rows.some((d) => d.id === c.id)));
});

test('as conversas abertas trazem as mensagens, e o painel do lead traz os dados e a qualificação', async () => {
  await semearConversasFicticias(db, cargas, relogio);
  const [qualificado] = await listarLeadsQualificados(db, ctx);
  assert.ok(qualificado?.conversaId);
  const conversa = await obterConversa(db, ctx, qualificado.conversaId, relogio);
  assert.ok(conversa);
  assert.ok(conversa.mensagens.length >= 4);
  assert.ok(conversa.mensagens.some((m) => m.direcao === 'entrada'));
  assert.ok(conversa.mensagens.some((m) => m.direcao === 'saida'));
  const lead = await obterLeadDaConversa(db, ctx, qualificado.conversaId);
  assert.ok(lead);
  assert.ok(lead.dados);
  assert.ok(lead.qualificacoes.some((q) => q.status === 'qualificado'));
});

test('as listas de visitas, qualificados e indicações vêm cheias', async () => {
  await semearConversasFicticias(db, cargas, relogio);
  const visitas = await listarVisitas(db, ctx);
  for (const status of ['agendada', 'realizada', 'nao_compareceu', 'cancelada', 'sem_resultado'] as const) {
    assert.ok(
      visitas.some((v) => v.status === status),
      `sem visita ${status}`,
    );
  }
  assert.ok(visitas.some((v) => v.nova));
  assert.ok(visitas.some((v) => v.outrasNoMesmoHorario > 0));

  const qualificados = await listarLeadsQualificados(db, ctx);
  assert.ok(qualificados.length >= 3);
  assert.ok(qualificados.some((q) => q.persona && q.nivelIntencao && q.resumo && q.visitaEm));

  const indicacoes = await listarIndicacoesPendentes(db, ctx);
  assert.ok(indicacoes.some((i) => i.nova));
  assert.ok(indicacoes.some((i) => i.produtoOrigem));
});

test('tudo fica no número do simulador, com telefones que não existem', async () => {
  await semearConversasFicticias(db, cargas, relogio);
  const { rows } = await pool.query(
    `SELECT DISTINCT w."phoneNumberId" FROM "Conversas" c JOIN "WaAccounts" w ON w.id = c."waAccountId"`,
  );
  assert.deepEqual(
    rows.map((r) => r.phoneNumberId),
    ['simulador'],
  );
  const fora = await pool.query(`SELECT telefone FROM "Leads" WHERE telefone NOT LIKE $1`, [
    `${PREFIXO_TELEFONE_FICTICIO}%`,
  ]);
  assert.equal(fora.rowCount, 0);
});

test('rodar de novo não duplica nada', async () => {
  const primeira = await semearConversasFicticias(db, cargas, relogio);
  assert.ok(primeira.conversas > CONVERSAS_POR_PAGINA);
  const antes = { conversas: await contar('Conversas'), mensagens: await contar('Mensagens') };
  const segunda = await semearConversasFicticias(db, cargas, relogio);
  assert.equal(segunda.conversas, 0);
  assert.deepEqual({ conversas: await contar('Conversas'), mensagens: await contar('Mensagens') }, antes);
});

test('o agendador e a manutenção não agem sobre as conversas fictícias nos três dias seguintes', async () => {
  await semearConversasFicticias(db, cargas, relogio);
  const estado = async () =>
    (
      await pool.query(
        `SELECT (SELECT count(*) FROM "Turns") AS turns, (SELECT count(*) FROM "Mensagens") AS mensagens,
                (SELECT string_agg(status::text, ',' ORDER BY id) FROM "Visitas") AS visitas,
                (SELECT string_agg(status::text, ',' ORDER BY id) FROM "Conversas") AS conversas`,
      )
    ).rows[0];
  const antes = await estado();
  assert.equal(Number(antes.turns), 0);
  for (let t = T0.getTime(); t <= T0.getTime() + 3 * DIA; t += 3600_000) {
    await executarAgendador(db, relogioFixo(new Date(t)));
    await executarManutencao(db, relogioFixo(new Date(t)));
  }
  assert.deepEqual(await estado(), antes);
});

test('sem o admin da plataforma, recusa: os avisos são do tenant dele', async () => {
  await limparTabelas(pool);
  await assert.rejects(() => semearConversasFicticias(db, cargas, relogio), /plataforma/);
});
