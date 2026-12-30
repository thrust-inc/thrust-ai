// Agendador, envios de visita (spec, "Visitas" e "Pipeline de entrada"): confirmação 24 h antes,
// lembrete 2 h antes, verificação 1 h depois e no dia seguinte às 10h (A13). Com a janela aberta e
// a conversa ativa vira Turn; senão, template.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { jobsDa, apagarJobs, eventoMensagem, receber, mensagensDa, turnsDa, PHONE_NUMBER_ID } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  lerArquivoProduto,
  importarProduto,
  executarAgendador,
  enviarMensagem,
  type CanalSaida,
  type EnvioTemplate,
  type ResultadoEnvio,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const HORA = 3600_000;
// Segunda-feira, 30/11/2026, 12h em São Paulo.
const T0 = new Date('2026-11-30T15:00:00Z');
// A visita: quarta-feira, 02/12/2026, 12h em São Paulo.
const VISITA = new Date(T0.getTime() + 48 * HORA);
const TELEFONE = '5511977776666';
// O mesmo número dos eventos de teste (conversa.ts).
const PHONE = PHONE_NUMBER_ID;
let relogio: ReturnType<typeof relogioFixo>;
let produtoId: string;
let waAccountId: string;
let leadId: string;
let conversaId: string;
let visitaId: string;
const um = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(T0);
  const arquivo = lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto('ficticio-jardim-aurora.json'), 'utf8')));
  produtoId = (await importarProduto(db, arquivo, relogio)).produtoId;
  waAccountId = (
    await um(
      `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'w', $1, now()) RETURNING id`,
      [PHONE],
    )
  ).id;
  leadId = (
    await um(
      `INSERT INTO "Leads" (id, telefone, "nomeCompleto", "updatedAt") VALUES (gen_random_uuid(), $1, 'Marina Souza Lima', now()) RETURNING id`,
      [TELEFONE],
    )
  ).id;
  conversaId = (
    await um(
      `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "produtoAtivoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING id`,
      [leadId, waAccountId, produtoId],
    )
  ).id;
  visitaId = (
    await um(
      `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, $4, now()) RETURNING id`,
      [leadId, produtoId, conversaId, VISITA],
    )
  ).id;
  for (const [finalidade, corpo] of Object.entries(CORPOS))
    await novoTemplate(`visita_${finalidade}`, finalidade, corpo);
});

// Os textos vêm da tabela, como a sincronização com a Meta os grava.
const CORPOS = {
  confirmacao:
    'Olá, {{nome}}! Passando para confirmar sua visita ao {{produto}} amanhã, {{data}}, às {{hora}}.\n\nO endereço é {{endereco}}. Você confirma?',
  lembrete: 'Oi, {{nome}}! Sua visita ao {{produto}} é hoje, às {{hora}}.\n\nO endereço é {{endereco}}.',
  verificacao_1: 'Oi, {{nome}}! Sua visita ao {{produto}} estava marcada para hoje. Ela aconteceu?',
  verificacao_2: 'Olá, {{nome}}! Sua visita ao {{produto}} estava marcada para ontem. Você conseguiu ir?',
};
const novoTemplate = (nome: string, finalidade: string, corpo: string | null, status = 'aprovado') =>
  pool.query(
    `INSERT INTO "Templates" (id, "waAccountId", nome, idioma, categoria, corpo, "statusAprovacao", finalidade, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'pt_BR', 'UTILITY', $3, $4, $5, now())`,
    [waAccountId, nome, corpo, status, finalidade],
  );
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** Leva o relógio para `ms` em relação ao horário da visita. */
const irPara = (ms: number) => relogio.avancar(VISITA.getTime() + ms - relogio.agora().getTime());
/** O lead escreveu há `horas`: a janela de 24 h conta daqui. */
const leadEscreveuHa = (horas: number) =>
  pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
    conversaId,
    new Date(relogio.agora().getTime() - horas * HORA),
  ]);
const visita = () => um(`SELECT * FROM "Visitas" WHERE id = $1`, [visitaId]);
const turns = async () => (await turnsDa(pool, conversaId)).map((t) => [t.trigger, t.status, t.visitaId]);
const templates = async () => (await mensagensDa(pool, conversaId, 'saida')).filter((m) => m.origem === 'template');
const encerrarTurns = () => pool.query(`UPDATE "Turns" SET status = 'ok' WHERE "conversaId" = $1`, [conversaId]);
const rodar = () => executarAgendador(db, relogio);

test('antes de 24 h da visita, nada sai', async () => {
  await leadEscreveuHa(1);
  irPara(-24 * HORA - 60_000);
  await leadEscreveuHa(1);
  await rodar();
  assert.deepEqual(await turns(), []);
  assert.equal((await visita()).dataEnvioConfirmacao, null);
});

test('24 h antes, com a janela aberta e a conversa ativa, a confirmação vira um Turn, uma vez só', async () => {
  irPara(-24 * HORA);
  await leadEscreveuHa(1);
  await rodar();
  await rodar();
  assert.deepEqual(await turns(), [['confirmacao', 'pendente', visitaId]]);
  assert.deepEqual((await visita()).dataEnvioConfirmacao, relogio.agora());
  const jobs = await jobsDa(pool, 'rodarTurno');
  assert.deepEqual(
    jobs.map((j) => j.payload),
    [{ conversaId }],
  );
  assert.deepEqual(await templates(), []);
});

test('com a janela fechada, a confirmação sai como template, com as variáveis preenchidas', async () => {
  irPara(-24 * HORA);
  await leadEscreveuHa(30);
  await rodar();
  await rodar();
  assert.deepEqual(await turns(), []);
  const [m, ...resto] = await templates();
  assert.equal(resto.length, 0);
  assert.equal(m.status, 'pendente');
  assert.deepEqual(m.templateParametros, {
    nome: 'Marina',
    produto: 'Jardim Aurora',
    data: 'quarta-feira, 2 de dezembro',
    hora: '12h',
    endereco: m.templateParametros.endereco,
  });
  assert.ok(m.templateParametros.endereco.length > 0);
  assert.match(
    m.texto,
    /^Olá, Marina! Passando para confirmar sua visita ao Jardim Aurora amanhã, quarta-feira, 2 de dezembro, às 12h\./,
  );
  const t = await um(`SELECT finalidade FROM "Templates" WHERE id = $1`, [m.templateId]);
  assert.equal(t.finalidade, 'confirmacao');
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: m.id }],
  );
  assert.deepEqual((await visita()).dataEnvioConfirmacao, relogio.agora());
});

test('em com_humano, o envio sai como template mesmo com a janela aberta', async () => {
  await pool.query(`UPDATE "Conversas" SET status = 'com_humano' WHERE id = $1`, [conversaId]);
  irPara(-24 * HORA);
  await leadEscreveuHa(1);
  await rodar();
  assert.deepEqual(await turns(), []);
  assert.equal((await templates()).length, 1);
});

test('com o agente pausado, o envio sai como template mesmo com a janela aberta (A51)', async () => {
  irPara(-24 * HORA);
  await leadEscreveuHa(1);
  await executarAgendador(db, relogio, { agentePausado: true });
  assert.deepEqual(await turns(), []);
  assert.equal((await templates()).length, 1);
});

test('sem template aprovado, o envio fora da janela é marcado como feito, com registro em Eventos', async () => {
  await pool.query(`UPDATE "Templates" SET "statusAprovacao" = 'pendente'`);
  irPara(-24 * HORA);
  await rodar();
  assert.deepEqual(await templates(), []);
  assert.deepEqual((await visita()).dataEnvioConfirmacao, relogio.agora());
  const eventos = (await pool.query(`SELECT tipo, "entidadeId", dados FROM "Eventos"`)).rows;
  assert.deepEqual(eventos, [
    { tipo: 'envio_visita_sem_template', entidadeId: visitaId, dados: { envio: 'confirmacao' } },
  ]);
});

test('o texto e as variáveis do template vêm da linha aprovada na tabela', async () => {
  await pool.query(`UPDATE "Templates" SET corpo = $1 WHERE finalidade = 'confirmacao'`, [
    'Oi, {{nome}}. Visita ao {{produto}} às {{hora}}?',
  ]);
  irPara(-24 * HORA);
  await rodar();
  const [m] = await templates();
  assert.equal(m.texto, 'Oi, Marina. Visita ao Jardim Aurora às 12h?');
  assert.deepEqual(m.templateParametros, { nome: 'Marina', produto: 'Jardim Aurora', hora: '12h' });
});

test('sem nome completo, a variável nome do template é o nome que o lead deu, e depois o do perfil', async () => {
  await pool.query(`UPDATE "Templates" SET corpo = 'Oi, {{nome}}.' WHERE finalidade IN ('confirmacao', 'lembrete')`);
  await pool.query(
    `UPDATE "Leads" SET "nomeCompleto" = NULL, "nomePreferido" = 'Nina', "nomePerfil" = 'Marina S.' WHERE id = $1`,
    [leadId],
  );
  irPara(-24 * HORA);
  await leadEscreveuHa(30);
  await rodar();
  assert.equal((await templates())[0]!.texto, 'Oi, Nina.');

  await pool.query(`UPDATE "Leads" SET "nomePreferido" = NULL WHERE id = $1`, [leadId]);
  irPara(-2 * HORA);
  await rodar();
  assert.equal((await templates())[1]!.texto, 'Oi, Marina.');
});

test('com dois templates aprovados da mesma finalidade, sai o de versão mais alta', async () => {
  await novoTemplate('visita_confirmacao_v10', 'confirmacao', 'Versão dez, {{nome}}.');
  await novoTemplate('visita_confirmacao_v2', 'confirmacao', 'Versão dois, {{nome}}.');
  await novoTemplate('visita_confirmacao_v11', 'confirmacao', 'Versão onze, {{nome}}.', 'pendente');
  irPara(-24 * HORA);
  await rodar();
  const [m] = await templates();
  assert.equal(m.texto, 'Versão dez, Marina.');
  const t = await um(`SELECT nome FROM "Templates" WHERE id = $1`, [m.templateId]);
  assert.equal(t.nome, 'visita_confirmacao_v10');
});

test('linha sem corpo não é usada: vale como sem template', async () => {
  await pool.query(`UPDATE "Templates" SET corpo = NULL WHERE finalidade = 'confirmacao'`);
  irPara(-24 * HORA);
  await rodar();
  assert.deepEqual(await templates(), []);
  const eventos = (await pool.query(`SELECT tipo, dados FROM "Eventos"`)).rows;
  assert.deepEqual(eventos, [{ tipo: 'envio_visita_sem_template', dados: { envio: 'confirmacao' } }]);
});

test('template com variável que o Agendador não sabe preencher não sai, com registro em Eventos', async () => {
  await pool.query(`UPDATE "Templates" SET corpo = $1 WHERE finalidade = 'confirmacao'`, [
    // O rótulo do atendente deixou de ser variável conhecida.
    'Olá, {{nome}}! Seu cupom é {{cupom}}, o código é {{1}} e quem recebe é o {{atendente}}.',
  ]);
  irPara(-24 * HORA);
  await rodar();
  assert.deepEqual(await templates(), []);
  assert.deepEqual((await visita()).dataEnvioConfirmacao, relogio.agora());
  const eventos = (await pool.query(`SELECT tipo, "entidadeId", dados FROM "Eventos"`)).rows;
  assert.deepEqual(eventos, [
    {
      tipo: 'envio_visita_sem_template',
      entidadeId: visitaId,
      dados: {
        envio: 'confirmacao',
        template: 'visita_confirmacao',
        variaveisDesconhecidas: ['cupom', '1', 'atendente'],
      },
    },
  ]);
});

for (const campo of ['dataOptOut', 'dataPedidoOptOut']) {
  test(`com ${campo} preenchido, nada sai e a marca fica vazia`, async () => {
    await pool.query(`UPDATE "Conversas" SET "${campo}" = $2 WHERE id = $1`, [conversaId, T0]);
    irPara(-24 * HORA);
    await leadEscreveuHa(1);
    await rodar();
    assert.deepEqual(await turns(), []);
    assert.deepEqual(await templates(), []);
    assert.equal((await visita()).dataEnvioConfirmacao, null);
  });
}

test('com um Turn pendente na conversa, o envio espera a passada seguinte (A2)', async () => {
  irPara(-24 * HORA);
  await receber(db, relogio, eventoMensagem({ texto: 'oi', data: relogio.agora(), telefone: TELEFONE }));
  await rodar();
  assert.deepEqual(await turns(), [['mensagem_lead', 'pendente', null]]);
  assert.equal((await visita()).dataEnvioConfirmacao, null);

  await encerrarTurns();
  relogio.avancar(60_000);
  await rodar();
  assert.deepEqual((await turns())[1], ['confirmacao', 'pendente', visitaId]);
});

test('a mensagem do lead prevalece sobre o Turn do envio, e a marca volta a ficar vazia (A2)', async () => {
  irPara(-24 * HORA);
  await leadEscreveuHa(1);
  await rodar();
  await receber(db, relogio, eventoMensagem({ texto: 'oi', data: relogio.agora(), telefone: TELEFONE }));
  assert.deepEqual(await turns(), [['mensagem_lead', 'pendente', null]]);
  assert.equal((await visita()).dataEnvioConfirmacao, null);
});

test('lembrete 2 h antes, verificação 1 h depois e de novo no dia seguinte às 10h', async () => {
  await pool.query(`UPDATE "Visitas" SET "dataEnvioConfirmacao" = $2 WHERE id = $1`, [visitaId, T0]);
  const passos: [number, string, string][] = [
    [-2 * HORA, 'lembrete', 'dataEnvioLembrete'],
    [1 * HORA, 'verificacao', 'dataEnvioVerificacao1'],
    // Quinta-feira, 10h em São Paulo: 22 h depois da visita das 12h.
    [22 * HORA, 'verificacao', 'dataEnvioVerificacao2'],
  ];
  for (const [quando, trigger, marca] of passos) {
    irPara(quando - 60_000);
    await leadEscreveuHa(1);
    await rodar();
    assert.equal((await visita())[marca], null, `${marca} um minuto antes`);
    irPara(quando);
    await rodar();
    assert.deepEqual((await visita())[marca], relogio.agora(), marca);
    assert.deepEqual((await turns()).at(-1), [trigger, 'pendente', visitaId]);
    await encerrarTurns();
  }
  assert.equal((await turns()).length, 3);
});

test('a verificação é pulada quando o lead já relatou o resultado, e sai quando só a equipe relatou', async () => {
  await pool.query(`UPDATE "Visitas" SET "dataEnvioConfirmacao" = $2, "dataEnvioLembrete" = $2 WHERE id = $1`, [
    visitaId,
    T0,
  ]);
  const relato = (origem: string) =>
    pool.query(
      `INSERT INTO "ResultadosVisita" (id, "visitaId", origem, resultado, "dataRelato", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2::"OrigemResultado", 'realizada', now(), now())`,
      [visitaId, origem],
    );
  await relato('equipe');
  await pool.query(`UPDATE "Visitas" SET status = 'realizada' WHERE id = $1`, [visitaId]);
  irPara(1 * HORA);
  await leadEscreveuHa(1);
  await rodar();
  assert.deepEqual(await turns(), [['verificacao', 'pendente', visitaId]]);

  await encerrarTurns();
  await relato('lead');
  irPara(22 * HORA);
  await leadEscreveuHa(1);
  await rodar();
  assert.equal((await turns()).length, 1);
  assert.deepEqual((await visita()).dataEnvioVerificacao2, relogio.agora());
});

test('visita cancelada é ignorada', async () => {
  await pool.query(`UPDATE "Visitas" SET status = 'cancelada' WHERE id = $1`, [visitaId]);
  irPara(-24 * HORA);
  await leadEscreveuHa(1);
  await rodar();
  assert.deepEqual(await turns(), []);
  assert.equal((await visita()).dataEnvioConfirmacao, null);
});

test('envio que perdeu a hora é marcado como feito, sem sair', async () => {
  // O worker ficou fora do ar: a confirmação e o lembrete venceram, e a visita já começou.
  irPara(5 * 60_000);
  await leadEscreveuHa(1);
  await rodar();
  const v = await visita();
  assert.deepEqual([v.dataEnvioConfirmacao, v.dataEnvioLembrete], [relogio.agora(), relogio.agora()]);
  assert.equal(v.dataEnvioVerificacao1, null);
  assert.deepEqual(await turns(), []);
  assert.deepEqual(await templates(), []);
});

test('sem relato 24 h depois da segunda verificação, a visita fica sem_resultado', async () => {
  const feito = new Date(VISITA.getTime() + 22 * HORA);
  await pool.query(
    `UPDATE "Visitas" SET "dataEnvioConfirmacao" = $2, "dataEnvioLembrete" = $2, "dataEnvioVerificacao1" = $2, "dataEnvioVerificacao2" = $2 WHERE id = $1`,
    [visitaId, feito],
  );
  irPara(46 * HORA - 60_000);
  await rodar();
  assert.equal((await visita()).status, 'agendada');
  irPara(46 * HORA);
  await rodar();
  assert.equal((await visita()).status, 'sem_resultado');
});

test('a SAÍDA envia o template pelo canal, mesmo com a janela fechada, e respeita o opt-out', async () => {
  irPara(-2 * HORA);
  await pool.query(`UPDATE "Visitas" SET "dataEnvioConfirmacao" = $2 WHERE id = $1`, [visitaId, T0]);
  await leadEscreveuHa(30);
  await rodar();
  const [m] = await templates();
  const enviados: EnvioTemplate[] = [];
  const naoUsado = async (): Promise<ResultadoEnvio> => ({ status: 'falhou', codigoErro: 'nao_usado' });
  const canal: CanalSaida = {
    enviarTexto: naoUsado,
    enviarMidia: naoUsado,
    enviarInterativa: naoUsado,
    enviarTemplate: async (envio) => {
      enviados.push(envio);
      return { status: 'enviada', waMessageId: 'wamid.TEMPLATE' };
    },
  };
  await enviarMensagem(db, m.id, { canal, relogio });
  assert.equal(enviados.length, 1);
  assert.deepEqual(
    { ...enviados[0], parametros: Object.keys(enviados[0]!.parametros).sort() },
    {
      mensagemId: m.id,
      phoneNumberId: PHONE,
      destino: { telefone: TELEFONE, bsuid: null },
      nome: 'visita_lembrete',
      idioma: 'pt_BR',
      parametros: ['endereco', 'hora', 'nome', 'produto'],
    },
  );
  assert.equal((await templates())[0].status, 'enviada');

  // Outro template, agora com opt-out: não sai.
  await pool.query(`UPDATE "Mensagens" SET status = 'pendente', "waMessageId" = NULL WHERE id = $1`, [m.id]);
  await pool.query(`UPDATE "Conversas" SET "dataOptOut" = $2 WHERE id = $1`, [conversaId, relogio.agora()]);
  await enviarMensagem(db, m.id, { canal, relogio });
  assert.equal(enviados.length, 1);
  const depois = (await templates())[0];
  assert.deepEqual([depois.status, depois.codigoErro], ['falhou', 'opt_out']);
  await apagarJobs(pool);
});

test('com o local da visita preenchido, a variável endereco do template é o local, e não o endereço do produto', async () => {
  await pool.query(`UPDATE "Produtos" SET "enderecoVisita" = $2 WHERE id = $1`, [
    produtoId,
    'Av. das Palmeiras, 50, Centro',
  ]);
  irPara(-24 * HORA);
  await leadEscreveuHa(30);
  await rodar();
  const [m] = await templates();
  assert.equal(m.templateParametros.endereco, 'Av. das Palmeiras, 50, Centro');
});
