import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { MODELOS_DE_TESTE as modelos } from '../conversa.ts';
import { criarBase } from '../fixtures.ts';
import { ctxAdmin, inserirAviso, inserirLeadComConversa, inserirQualificacao, inserirVisita } from './apoio.ts';
import {
  criarDb,
  contarComAgente,
  relogioFixo,
  listarLeads,
  listarPendencias,
  listarVisitas,
  registrarResultadoDaEquipe,
  ErroSemPermissao,
  type CtxUsuario,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-17T14:00:00Z');
const HORA = 3600_000;
const em = (horas: number) => new Date(T0.getTime() + horas * HORA);
let relogio: ReturnType<typeof relogioFixo>;
let base: Awaited<ReturnType<typeof criarBase>>;
let ctx: CtxUsuario;
let proximo = 0;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
  relogio = relogioFixo(T0);
  ctx = await ctxAdmin(db, relogio);
  proximo = 1;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

type Conversa = { status?: string; ultimaDoLead?: number; ultimaNossa?: number; real?: boolean };
/** Um lead com a conversa no estado pedido. As horas são em relação a agora: -2 é há 2 horas. */
async function lead(nome: string, c: Conversa = {}) {
  const l = await inserirLeadComConversa(
    pool,
    base.waAccountId,
    `55119999${String(10000 + proximo++).slice(-5)}`,
    nome,
  );
  await pool.query(
    `UPDATE "Conversas" SET status = $2, "dataUltimaEntrada" = $3, "dataConversaReal" = $4 WHERE id = $1`,
    [
      l.conversaId,
      c.status ?? 'ativa',
      c.ultimaDoLead === undefined ? null : em(c.ultimaDoLead),
      c.real === false ? null : T0,
    ],
  );
  for (const [direcao, origem, quando] of [
    ['entrada', 'lead', c.ultimaDoLead],
    ['saida', 'humano', c.ultimaNossa],
  ] as const) {
    if (quando === undefined) continue;
    await pool.query(
      `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now())`,
      [l.conversaId, direcao, origem, `${direcao} de ${nome}`, em(quando)],
    );
  }
  return { ...l, produtoId: base.produtoId };
}
const resumo = async () => (await listarPendencias(db, ctx, relogio, modelos)).map((p) => [p.tipo, p.lead.nome]);

/** O Agendador grava a marca e a mensagem, ou o Turn, com a mesma hora. */
async function confirmacaoEnviada(l: { conversaId: string }, visitaId: string, horas: number) {
  await pool.query(`UPDATE "Visitas" SET "dataEnvioConfirmacao" = $2 WHERE id = $1`, [visitaId, em(horas)]);
  await pool.query(
    `INSERT INTO "Turns" (id, "conversaId", "visitaId", trigger, status, "runAt", "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'confirmacao', 'ok', $3, $3, now())`,
    [l.conversaId, visitaId, em(horas)],
  );
}

test('sem nada a fazer, a fila é vazia: a conversa com o agente e a respondida há pouco não entram', async () => {
  await lead('Com o agente', { ultimaDoLead: -1 });
  await lead('Respondida', { status: 'com_humano', ultimaDoLead: -2, ultimaNossa: -1 });
  assert.deepEqual(await resumo(), []);
});

test('a fila vai do mais urgente para o menos: resposta, janela, confirmação, resultado, parada e indicação', async () => {
  const indicar = await lead('Indicar', { ultimaDoLead: -5 });
  await inserirAviso(pool, {
    tenantId: ctx.tenantId,
    conversaId: indicar.conversaId,
    tipo: 'indicacao_pendente',
    payload: { motivo: 'produto_nao_serve' },
  });
  await lead('Parada', { status: 'com_humano', ultimaDoLead: -50, ultimaNossa: -49 });
  const foi = await lead('Resultado', { ultimaDoLead: -30 });
  await inserirVisita(pool, { ...foi, dataHora: em(-20) });
  const vai = await lead('Confirmar', { ultimaDoLead: -40 });
  await confirmacaoEnviada(vai, await inserirVisita(pool, { ...vai, dataHora: em(4) }), -20);
  await lead('Janela', { status: 'com_humano', ultimaDoLead: -22, ultimaNossa: -21 });
  await lead('Espera pouco', { status: 'com_humano', ultimaDoLead: -0.2 });
  await lead('Espera muito', { status: 'com_humano', ultimaDoLead: -2 });

  assert.deepEqual(await resumo(), [
    ['responder', 'Espera muito'],
    ['responder', 'Espera pouco'],
    ['janela', 'Janela'],
    ['confirmar', 'Confirmar'],
    ['resultado', 'Resultado'],
    ['parada', 'Parada'],
    ['indicar', 'Indicar'],
  ]);
});

const passagem = (conversaId: string, motivo: string, horas: number) =>
  pool.query(
    `INSERT INTO "Eventos" (id, tipo, entidade, "entidadeId", ator, dados, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), 'handoff', 'Conversas', $1, 'agente', $2, $3, $3)`,
    [conversaId, JSON.stringify({ motivo }), em(horas)],
  );
/** O produto da base passa a ter o modelo de teste, e a conversa é dele. */
const conduzir = (conversaId: string) =>
  pool.query(
    `WITH p AS (UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $2 RETURNING id)
     UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`,
    [conversaId, base.produtoId],
  );

test('a espera traz a última mensagem, desde quando e por que a conversa foi para a equipe, nas palavras da definição', async () => {
  const l = await lead('Marina', { status: 'com_humano', ultimaDoLead: -1 });
  await conduzir(l.conversaId);
  await passagem(l.conversaId, 'pediu_pessoa', -5);
  await passagem(l.conversaId, 'imovel_proprio', -1);
  const [p] = await listarPendencias(db, ctx, relogio, modelos);
  assert.ok(p?.tipo === 'responder');
  assert.equal(p.conversaId, l.conversaId);
  assert.deepEqual(p.quando, em(-1));
  assert.deepEqual(p.passagem, {
    motivos: [{ motivo: 'imovel_proprio', descricao: 'Já tem imóvel próprio' }],
    em: em(-1),
  });
  assert.equal(p.mensagem, 'entrada de Marina');
});

test('a conversa que a equipe assumiu não tem motivo, e o motivo de antes dos modelos tem a descrição antiga', async () => {
  await lead('Assumida', { status: 'com_humano', ultimaDoLead: -2 });
  const antiga = await lead('Antiga', { status: 'com_humano', ultimaDoLead: -1 });
  await passagem(antiga.conversaId, 'reclamacao', -1);
  const fila = await listarPendencias(db, ctx, relogio, modelos);
  assert.deepEqual(
    fila.map((p) => [p.lead.nome, p.tipo === 'responder' && (p.passagem?.motivos[0]?.descricao ?? null)]),
    [
      ['Assumida', null],
      ['Antiga', 'Reclamou do atendimento'],
    ],
  );
});

test('quem espera o horário tem uma linha só, a de marcar a visita, até a visita ser marcada', async () => {
  // A última mensagem é nossa e a janela está longe de fechar: sem a linha de marcar, sairia da fila.
  const l = await lead('Ana', { status: 'com_humano', ultimaDoLead: -2, ultimaNossa: -1 });
  await conduzir(l.conversaId);
  await passagem(l.conversaId, 'confirmar_horario', -2);
  await pool.query(
    `INSERT INTO "RespostasObjetivo" (id, "conversaId", chave, valor, "updatedAt") VALUES (gen_random_uuid(), $1, 'convite', 'sábado de manhã', now())`,
    [l.conversaId],
  );
  const [p, ...resto] = await listarPendencias(db, ctx, relogio, modelos);
  assert.deepEqual(resto, []);
  assert.ok(p?.tipo === 'marcar');
  assert.deepEqual([p.lead.nome, p.quando, p.preferencia, p.mensagem], ['Ana', em(-2), ['sábado de manhã'], null]);

  // O lead escreve: continua uma linha só, agora com o que ele disse.
  await pool.query(
    `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'entrada', 'lead', 'e aí, deu certo?', $2, now())`,
    [l.conversaId, em(-0.5)],
  );
  const depois = await listarPendencias(db, ctx, relogio, modelos);
  assert.equal(depois.length, 1);
  assert.ok(depois[0]?.tipo === 'marcar');
  assert.equal(depois[0].mensagem, 'e aí, deu certo?');

  await inserirVisita(pool, { ...l, dataHora: em(48) });
  assert.deepEqual(
    (await listarPendencias(db, ctx, relogio, modelos)).map((x) => x.tipo),
    ['responder'],
  );
});

test('a conversa que chegou à equipe e ninguém abriu pede resposta, mesmo com a última mensagem nossa', async () => {
  const l = await lead('Marina', { status: 'com_humano', ultimaDoLead: -1, ultimaNossa: -0.9 });
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: l.conversaId, tipo: 'handoff' });
  assert.deepEqual(await resumo(), [['responder', 'Marina']]);
});

test('o resumo conta só o que o agente tocou nas últimas 24 h, por aba', async () => {
  await lead('Ativa', { ultimaDoLead: -1 });
  await lead('Antiga', { ultimaDoLead: -30 });
  await lead('Da equipe', { status: 'com_humano', ultimaDoLead: -1 });
  await lead('Na triagem', { ultimaDoLead: -1, real: false });
  assert.deepEqual(await contarComAgente(db, ctx, relogio), { conversas: 1, triagem: 1 });
});

test('quem pediu para não receber mensagens não entra na fila de conversa', async () => {
  const l = await lead('Saiu', { status: 'com_humano', ultimaDoLead: -1 });
  await pool.query(`UPDATE "Conversas" SET "dataOptOut" = now() WHERE id = $1`, [l.conversaId]);
  assert.deepEqual(await resumo(), []);
});

test('a confirmação diz se saiu de verdade e se o lead escreveu depois dela', async () => {
  const visita = async (nome: string, ultimaDoLead: number) => {
    const l = await lead(nome, { ultimaDoLead });
    return { l, id: await inserirVisita(pool, { ...l, dataHora: em(5) }) };
  };
  await visita('Não chegou a hora', -30);
  const calada = await visita('Sem resposta', -30);
  await confirmacaoEnviada(calada.l, calada.id, -19);
  const respondeu = await visita('Respondeu', -10);
  await confirmacaoEnviada(respondeu.l, respondeu.id, -19);
  // Marcada com menos de 24 h: a marca nasce preenchida, sem nenhum envio.
  const emCima = await visita('Em cima da hora', -3);
  await pool.query(`UPDATE "Visitas" SET "dataEnvioConfirmacao" = $2 WHERE id = $1`, [emCima.id, em(-2)]);

  const estados = new Map((await listarVisitas(db, ctx)).map((v) => [v.lead.nome, v.confirmacao]));
  assert.deepEqual(Object.fromEntries(estados), {
    'Não chegou a hora': 'a_enviar',
    'Sem resposta': 'sem_resposta',
    Respondeu: 'respondeu',
    'Em cima da hora': 'nao_enviada',
  });
  assert.deepEqual(await resumo(), [['confirmar', 'Sem resposta']]);
});

test('a equipe registra o resultado da visita, e ela sai da fila', async () => {
  const l = await lead('Helena', { ultimaDoLead: -30 });
  const visitaId = await inserirVisita(pool, { ...l, dataHora: em(-20) });
  assert.deepEqual(await resumo(), [['resultado', 'Helena']]);

  const r = await registrarResultadoDaEquipe(
    db,
    ctx,
    { visitaId, resultado: 'realizada', impressao: 'duvida' },
    relogio,
  );
  assert.deepEqual(r, { ok: true, status: 'realizada' });
  assert.deepEqual(await resumo(), []);
  const relato = (await pool.query(`SELECT origem, resultado, impressao, "relatadoPor" FROM "ResultadosVisita"`)).rows;
  assert.deepEqual(relato, [
    { origem: 'equipe', resultado: 'realizada', impressao: 'duvida', relatadoPor: ctx.userId },
  ]);
  const evento = (await pool.query(`SELECT ator, "userId" FROM "Eventos" WHERE tipo = 'resultado_visita'`)).rows;
  assert.deepEqual(evento, [{ ator: 'usuario', userId: ctx.userId }]);
});

test('a visita sem resposta do lead continua na fila por 14 dias', async () => {
  const l = await lead('Helena', { ultimaDoLead: -30 });
  await inserirVisita(pool, { ...l, dataHora: em(-13 * 24), status: 'sem_resultado' });
  assert.deepEqual(await resumo(), [['resultado', 'Helena']]);
  relogio.avancar(2 * 24 * HORA);
  assert.deepEqual(await resumo(), []);
});

test('o relato do lead vale mais que o da equipe', async () => {
  const l = await lead('Helena');
  const visitaId = await inserirVisita(pool, { ...l, dataHora: em(-20), status: 'nao_compareceu' });
  await pool.query(
    `INSERT INTO "ResultadosVisita" (id, "visitaId", origem, resultado, "dataRelato", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'lead', 'nao_compareceu', $2, now())`,
    [visitaId, em(-10)],
  );
  const r = await registrarResultadoDaEquipe(db, ctx, { visitaId, resultado: 'realizada' }, relogio);
  assert.deepEqual(r, { ok: true, status: 'nao_compareceu' });
});

test('registrar o resultado pede permissão, visita que já passou e produto do tenant', async () => {
  const l = await lead('Helena');
  const futura = await inserirVisita(pool, { ...l, dataHora: em(5) });
  const args = { visitaId: futura, resultado: 'realizada' as const };
  await assert.rejects(
    registrarResultadoDaEquipe(db, { ...ctx, permissoes: ['alertas.ver'] }, args, relogio),
    ErroSemPermissao,
  );
  assert.deepEqual(await registrarResultadoDaEquipe(db, ctx, args, relogio), { ok: false, codigo: 'estado_invalido' });

  const outro = (
    await pool.query(
      `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Incorporadora Y', 'incorporadora', now()) RETURNING id`,
    )
  ).rows[0].id;
  await pool.query(`UPDATE "Visitas" SET "dataHora" = $2 WHERE id = $1`, [futura, em(-5)]);
  assert.deepEqual(await registrarResultadoDaEquipe(db, { ...ctx, tenantId: outro }, args, relogio), {
    ok: false,
    codigo: 'nao_encontrada',
  });
  assert.deepEqual(await listarPendencias(db, { ...ctx, tenantId: outro }, relogio, modelos), []);
  assert.deepEqual(await listarLeads(db, { ...ctx, tenantId: outro }, relogio, modelos), []);
});

test('a lista de leads tem uma linha por lead, com a etapa em que ele está', async () => {
  const indicar = await lead('Para indicar', { ultimaDoLead: -8 });
  for (const motivo of ['pediu_outro_produto', 'produto_nao_serve']) {
    await inserirAviso(pool, {
      tenantId: ctx.tenantId,
      conversaId: indicar.conversaId,
      tipo: 'indicacao_pendente',
      payload: { motivo },
      createdAt: em(motivo === 'produto_nao_serve' ? -1 : -2),
    });
  }
  await lead('Conversando', { ultimaDoLead: -7 });
  const qualificado = await lead('Qualificado', { ultimaDoLead: -6 });
  await inserirQualificacao(pool, qualificado);
  // Qualificado e com a equipe para marcar o horário: a etapa continua sendo a de qualificado.
  const esperando = await lead('Qualificado com a equipe', { ultimaDoLead: -5, status: 'com_humano' });
  await inserirQualificacao(pool, esperando);
  await conduzir(esperando.conversaId);
  await passagem(esperando.conversaId, 'confirmar_horario', -5);
  const comVisita = await lead('Com visita', { ultimaDoLead: -4 });
  await inserirQualificacao(pool, comVisita);
  await inserirVisita(pool, { ...comVisita, dataHora: em(48) });
  const visitou = await lead('Visitou', { ultimaDoLead: -3 });
  await inserirVisita(pool, { ...visitou, dataHora: em(-48), status: 'realizada' });
  // Quem antes era desqualificado: está com o especialista, com o motivo, ou segue em conversa.
  const passado = await lead('Passado', { ultimaDoLead: -2, status: 'com_humano' });
  await inserirQualificacao(pool, { ...passado, status: 'em_andamento' });
  await conduzir(passado.conversaId);
  await passagem(passado.conversaId, 'imovel_proprio', -2);
  const antigo = await lead('Desqualificado antigo', { ultimaDoLead: -1.5 });
  await inserirQualificacao(pool, { ...antigo, status: 'desqualificado' });
  // Passado e devolvido ao agente: volta a em conversa, e o motivo fica.
  const devolvido = await lead('Devolvido', { ultimaDoLead: -1 });
  await passagem(devolvido.conversaId, 'pediu_pessoa', -3);
  await lead('Assumido sem motivo', { ultimaDoLead: -0.5, status: 'com_humano' });
  await lead('Na triagem', { ultimaDoLead: -1, real: false });

  const lista = await listarLeads(db, ctx, relogio, modelos);
  assert.deepEqual(
    lista.map((l) => [l.lead.nome, l.etapa, l.qualificado, l.passagem?.motivos[0]?.descricao ?? null]),
    [
      ['Assumido sem motivo', 'com_especialista', false, null],
      ['Devolvido', 'em_conversa', false, 'pediu_pessoa'],
      ['Desqualificado antigo', 'em_conversa', false, null],
      ['Passado', 'com_especialista', false, 'Já tem imóvel próprio'],
      ['Visitou', 'visitou', false, null],
      ['Com visita', 'com_visita', true, null],
      ['Qualificado com a equipe', 'qualificado', true, 'Confirmar o horário da visita'],
      ['Qualificado', 'qualificado', true, null],
      ['Conversando', 'em_conversa', false, null],
      ['Para indicar', 'para_indicar', false, null],
    ],
  );
  assert.deepEqual(lista[5]?.visita?.dataHora, em(48));
  assert.equal(lista[9]?.motivoIndicacao, 'produto_nao_serve');
  assert.equal(lista[6]?.status, 'com_humano');
});

test('o lead da Triagem marcado para indicação entra na lista, menos o que a equipe mandou para lá', async () => {
  const marcar = async (nome: string) => {
    const l = await lead(nome, { ultimaDoLead: -1, real: false });
    await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: l.conversaId, tipo: 'indicacao_pendente' });
    return l;
  };
  await marcar('Paulo');
  const devolvido = await marcar('Devolvido');
  await pool.query(`UPDATE "Conversas" SET "dataEnvioTriagem" = now() WHERE id = $1`, [devolvido.conversaId]);
  assert.deepEqual(
    (await listarLeads(db, ctx, relogio, modelos)).map((l) => [l.lead.nome, l.etapa]),
    [['Paulo', 'para_indicar']],
  );
});

test('a visita que passou sem resultado segue em com visita, à espera do registro', async () => {
  const l = await lead('Helena', { ultimaDoLead: -30 });
  await inserirVisita(pool, { ...l, dataHora: em(-20) });
  const [h] = await listarLeads(db, ctx, relogio, modelos);
  assert.equal(h?.etapa, 'com_visita');
  assert.equal(h?.visita?.precisaDeResultado, true);
});
