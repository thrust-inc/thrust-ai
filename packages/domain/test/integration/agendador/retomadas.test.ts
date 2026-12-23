// Agendador, retomadas (docs/plan/modelos-de-atendimento.md, "Retomadas"): a lista é do modelo de
// atendimento do produto, gravada no banco. Cada uma sai no prazo dela, contado da última mensagem
// do lead: com a janela de 24 h aberta, como Turn do agente; com a janela fechada, pelo template.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarCanal,
  receberTexto,
  apagarJobs,
  conversaDoLead,
  turnsDa,
  mensagensDa,
  MODELOS_DE_TESTE,
} from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  executarAgendador,
  modeloDaConversa,
  montarContextoConduzido,
  validarRetomadas,
  enviarMensagem,
  type CanalSaida,
  type EnvioTemplate,
  type ResultadoEnvio,
  CTX_AGENTE,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const HORA = 3600_000;
const DIA = 24 * HORA;
// Meio-dia em São Paulo: 20 horas depois são 8h, fora do silêncio.
const T0 = new Date('2026-12-01T15:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let produtoId: string;
let waAccountId: string;

const retomada = (ordem: number, prazoMinutos: number, template: string | null, orientacao: string | null = null) =>
  pool.query(
    `INSERT INTO "Retomadas" (id, modelo, ordem, "prazoMinutos", template, orientacao, "updatedAt")
     VALUES (gen_random_uuid(), 'teste', $1, $2, $3, $4, now())`,
    [ordem, prazoMinutos, template, orientacao],
  );
const template = (nome: string, corpo: string, status = 'aprovado') =>
  pool.query(
    `INSERT INTO "Templates" (id, "waAccountId", nome, idioma, categoria, corpo, "statusAprovacao", finalidade, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'pt_BR', 'MARKETING', $3, $4, 'outra', now())`,
    [waAccountId, nome, corpo, status],
  );

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  ({ produtoId, waAccountId } = await criarCanal(pool));
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $1`, [produtoId]);
  await retomada(1, 20 * 60, null, 'Retomar a dúvida que ficou aberta.');
  await retomada(2, 3 * 24 * 60, 'retomada_2');
  await retomada(3, 7 * 24 * 60, 'retomada_3');
  await template('retomada_2', 'Oi, {{nome}}! Ainda dá para conhecer o {{produto}}.');
  await template('retomada_3', 'Oi, {{nome}}! Vamos parar por aqui.');
  relogio = relogioFixo(T0);
  await leadEscreve();
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const encerrarTurns = () => pool.query(`UPDATE "Turns" SET status = 'ok' WHERE "conversaId" = $1`, [conversaId]);
/** O lead escreve agora, numa conversa do produto, já com três objetivos respondidos e o nome dito. */
async function leadEscreve() {
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  await pool.query(`UPDATE "Conversas" SET "conversaReal" = true, "produtoAtivoId" = $2 WHERE id = $1`, [
    conversaId,
    produtoId,
  ]);
  await pool.query(`UPDATE "Leads" SET "nomePreferido" = 'Ana'`);
  await encerrarTurns();
  await apagarJobs(pool);
}
const rodar = (opcoes: { agentePausado?: boolean } = {}) => executarAgendador(db, relogio, opcoes);
const turnosDeRetomada = async () => (await turnsDa(pool, conversaId)).filter((t) => t.trigger === 'nudge').length;
const templates = async () =>
  (await mensagensDa(pool, conversaId, 'saida')).filter((m) => m.origem === 'template').map((m) => m.texto);
const conversa = () => conversaDoLead(pool);
const irPara = (ms: number) => relogio.avancar(T0.getTime() + ms - relogio.agora().getTime());
const eventos = async (tipo: string) =>
  (await pool.query(`SELECT dados FROM "Eventos" WHERE tipo = $1 ORDER BY "createdAt", id`, [tipo])).rows.map(
    (e) => e.dados,
  );

test('a primeira retomada sai no prazo dela, com a janela aberta, como Turn do agente', async () => {
  irPara(20 * HORA - 60_000);
  await rodar();
  assert.equal(await turnosDeRetomada(), 0);

  irPara(20 * HORA);
  await rodar();
  await rodar();
  assert.equal(await turnosDeRetomada(), 1);
  assert.deepEqual(await templates(), []);
  const c = await conversa();
  assert.deepEqual([c.nudgesEnviados, c.dataUltimoNudge], [1, relogio.agora()]);
});

test('o turno da retomada leva a orientação dela para o agente', async () => {
  irPara(20 * HORA);
  await rodar();
  const cliente = db.cliente(CTX_AGENTE);
  const conduzido = (await modeloDaConversa(cliente, conversaId, MODELOS_DE_TESTE))!;
  const { contexto } = await montarContextoConduzido(
    cliente,
    { conversaId, produtoId: conduzido.produtoId },
    conduzido.modelo,
    relogio.agora(),
    { trigger: 'nudge', visitaId: null },
  );
  assert.deepEqual(contexto.motivoDoTurno, { tipo: 'nudge', orientacao: 'Retomar a dúvida que ficou aberta.' });
});

test('as seguintes contam da última mensagem do lead e, com a janela fechada, saem pelo template', async () => {
  irPara(20 * HORA);
  await rodar();
  await encerrarTurns();
  irPara(3 * DIA - 60_000);
  await rodar();
  assert.deepEqual(await templates(), []);

  irPara(3 * DIA);
  await rodar();
  await rodar();
  assert.deepEqual(await templates(), ['Oi, Ana! Ainda dá para conhecer o Residencial Teste.']);
  assert.equal(await turnosDeRetomada(), 1);

  irPara(7 * DIA);
  await rodar();
  assert.equal((await templates())[1], 'Oi, Ana! Vamos parar por aqui.');
  // Depois da última, nada mais sai.
  irPara(30 * DIA);
  await rodar();
  assert.equal((await templates()).length, 2);
  assert.equal((await conversa()).nudgesEnviados, 3);
});

test('quando o lead escreve, a lista recomeça da mensagem dele', async () => {
  irPara(20 * HORA);
  await rodar();
  assert.equal(await turnosDeRetomada(), 1);
  await encerrarTurns();
  // O lead volta ao meio-dia: 20 horas depois são 8h, fora do silêncio.
  relogio.avancar(4 * HORA);
  const escreveuEm = relogio.agora();
  await receberTexto(db, relogio, 'voltei');
  await pool.query(`UPDATE "Conversas" SET "nudgesEnviados" = 0 WHERE id = $1`, [conversaId]); // o Controle zera
  await encerrarTurns();
  relogio.avancar(20 * HORA - 60_000);
  await rodar();
  assert.equal(await turnosDeRetomada(), 1);
  relogio.avancar(60_000);
  assert.equal(relogio.agora().getTime(), escreveuEm.getTime() + 20 * HORA);
  await rodar();
  assert.equal(await turnosDeRetomada(), 2);
});

test('das 22h às 8h nada sai: a retomada que vence de madrugada sai às 8h', async () => {
  // O lead escreveu às 9h: 20 horas depois são 5h.
  await pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
    conversaId,
    new Date('2026-12-01T12:00:00Z'),
  ]);
  relogio.avancar(new Date('2026-12-02T08:00:00Z').getTime() - relogio.agora().getTime());
  await rodar();
  assert.equal(await turnosDeRetomada(), 0);
  relogio.avancar(3 * HORA);
  await rodar();
  assert.equal(await turnosDeRetomada(), 1);
});

test('retomada de até 24 horas sem template, que o silêncio empurrou para depois da janela, é pulada', async () => {
  // O lead escreveu às 6h: a retomada de 20 horas vence às 2h, e às 8h a janela já fechou.
  await pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
    conversaId,
    new Date('2026-12-01T09:00:00Z'),
  ]);
  relogio.avancar(new Date('2026-12-02T11:00:00Z').getTime() - relogio.agora().getTime());
  await rodar();
  assert.equal(await turnosDeRetomada(), 0);
  assert.deepEqual(await templates(), []);
  assert.equal((await conversa()).nudgesEnviados, 1);
  assert.deepEqual(await eventos('retomada_pulada'), [{ ordem: 1, motivo: 'janela_fechada_sem_template' }]);
});

test('com template ligado, a retomada de até 24 horas que caiu fora da janela sai por ele', async () => {
  await pool.query(`UPDATE "Retomadas" SET template = 'retomada_2' WHERE ordem = 1`);
  await pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
    conversaId,
    new Date('2026-12-01T09:00:00Z'),
  ]);
  relogio.avancar(new Date('2026-12-02T11:00:00Z').getTime() - relogio.agora().getTime());
  await rodar();
  assert.equal((await templates()).length, 1);
});

test('quem não disse o nome não recebe retomada por template', async () => {
  await pool.query(`UPDATE "Leads" SET "nomePreferido" = NULL, "nomePerfil" = 'Aninha'`);
  await pool.query(`UPDATE "Conversas" SET "nudgesEnviados" = 1 WHERE id = $1`, [conversaId]);
  irPara(3 * DIA);
  await rodar();
  assert.deepEqual(await templates(), []);
  assert.equal((await conversa()).nudgesEnviados, 2);
  assert.deepEqual(await eventos('retomada_pulada'), [{ ordem: 2, motivo: 'sem_nome' }]);
});

test('template que não está aprovado na conta, ou com variável desconhecida, não sai, e fica registrado', async () => {
  await pool.query(`UPDATE "Templates" SET "statusAprovacao" = 'pendente' WHERE nome = 'retomada_2'`);
  await pool.query(`UPDATE "Templates" SET corpo = 'Oi, {{nome}}! Cupom {{cupom}}.' WHERE nome = 'retomada_3'`);
  await pool.query(`UPDATE "Conversas" SET "nudgesEnviados" = 1 WHERE id = $1`, [conversaId]);
  irPara(3 * DIA);
  await rodar();
  irPara(7 * DIA);
  await rodar();
  assert.deepEqual(await templates(), []);
  assert.deepEqual(await eventos('retomada_pulada'), [
    { ordem: 2, motivo: 'sem_template', template: 'retomada_2' },
    { ordem: 3, motivo: 'sem_template', template: 'retomada_3' },
  ]);
});

test('não recebe retomada: sem três objetivos, passada ao especialista, com visita, com opt-out ou desqualificada', async () => {
  const casos: [string, string][] = [
    ['sem três objetivos respondidos', `UPDATE "Conversas" SET "conversaReal" = false`],
    ['já passada ao especialista', `UPDATE "Conversas" SET "dataPrimeiraPassagem" = now()`],
    ['com a equipe', `UPDATE "Conversas" SET status = 'com_humano'`],
    ['com opt-out', `UPDATE "Conversas" SET "dataOptOut" = now()`],
    [
      'com visita marcada',
      `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", "updatedAt")
       SELECT gen_random_uuid(), "leadId", "produtoAtivoId", id, now() + interval '30 days', now() FROM "Conversas"`,
    ],
    [
      'desqualificada',
      `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "updatedAt")
       SELECT gen_random_uuid(), "leadId", "produtoAtivoId", 'desqualificado', now() FROM "Conversas"`,
    ],
  ];
  for (const [caso, sql] of casos) {
    await limparTabelas(pool);
    ({ produtoId, waAccountId } = await criarCanal(pool));
    await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $1`, [produtoId]);
    await retomada(1, 20 * 60, null);
    relogio = relogioFixo(T0);
    await leadEscreve();
    await pool.query(sql);
    irPara(20 * HORA);
    await rodar();
    assert.equal(await turnosDeRetomada(), 0, caso);
    assert.equal((await conversa()).nudgesEnviados, 0, caso);
  }
});

test('produto sem modelo, ou modelo sem retomadas, não retoma ninguém', async () => {
  await pool.query(`DELETE FROM "Retomadas"`);
  irPara(20 * HORA);
  await rodar();
  assert.equal(await turnosDeRetomada(), 0);
  await retomada(1, 20 * 60, null);
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = NULL`);
  await rodar();
  assert.equal(await turnosDeRetomada(), 0);
});

test('com um Turn pendente, a retomada espera e não conta; com o agente pausado, nenhuma sai', async () => {
  irPara(20 * HORA);
  await pool.query(
    `INSERT INTO "Turns" (id, "conversaId", trigger, status, "runAt", "updatedAt") VALUES (gen_random_uuid(), $1, 'mensagem_lead', 'pendente', now(), now())`,
    [conversaId],
  );
  await rodar();
  assert.equal(await turnosDeRetomada(), 0);
  await encerrarTurns();
  await rodar({ agentePausado: true });
  assert.equal(await turnosDeRetomada(), 0);
  await rodar();
  assert.equal(await turnosDeRetomada(), 1);
});

// A retomada vale do prazo dela até o prazo da seguinte; a última, por mais 24 horas. Depois disso
// ela é contada sem sair: uma conversa antiga não recebe a lista inteira de uma vez.
test('depois de uma parada do sistema, só a retomada que ainda vale sai, e as vencidas são contadas sem sair', async () => {
  // Nada rodou por 4 dias: a primeira (20 h) venceu, e a segunda (3 dias) ainda vale até os 7 dias.
  irPara(4 * DIA);
  await rodar();
  await rodar();
  await rodar();
  assert.equal(await turnosDeRetomada(), 0);
  assert.deepEqual(await templates(), ['Oi, Ana! Ainda dá para conhecer o Residencial Teste.']);
  assert.equal((await conversa()).nudgesEnviados, 2);
});

test('conversa parada há mais tempo que a lista inteira não recebe nada', async () => {
  irPara(7 * DIA + 24 * HORA);
  await rodar();
  await rodar();
  assert.equal(await turnosDeRetomada(), 0);
  assert.deepEqual(await templates(), []);
});

test('retomada nova na lista não sai para quem já passou do prazo dela há mais de 24 horas', async () => {
  // A conversa recebeu as três e está parada há 20 dias.
  await pool.query(`UPDATE "Conversas" SET "nudgesEnviados" = 3 WHERE id = $1`, [conversaId]);
  await retomada(4, 14 * 24 * 60, 'retomada_3');
  irPara(20 * DIA);
  await rodar();
  assert.equal((await templates()).length, 0);
  // Quem está dentro das 24 horas depois do prazo recebe.
  await pool.query(`UPDATE "Conversas" SET "nudgesEnviados" = 3, "dataUltimaEntrada" = $2 WHERE id = $1`, [
    conversaId,
    new Date(relogio.agora().getTime() - 14 * DIA - HORA),
  ]);
  await rodar();
  assert.equal((await templates()).length, 1);
});

test('a SAÍDA envia o template da retomada pelo canal, com a janela fechada', async () => {
  await pool.query(`UPDATE "Conversas" SET "nudgesEnviados" = 1 WHERE id = $1`, [conversaId]);
  irPara(3 * DIA);
  await rodar();
  const [m] = (await mensagensDa(pool, conversaId, 'saida')).filter((x) => x.origem === 'template');
  const enviados: EnvioTemplate[] = [];
  const naoUsado = async (): Promise<ResultadoEnvio> => ({ status: 'falhou', codigoErro: 'nao_usado' });
  const canal: CanalSaida = {
    enviarTexto: naoUsado,
    enviarMidia: naoUsado,
    enviarInterativa: naoUsado,
    enviarTemplate: async (envio) => {
      enviados.push(envio);
      return { status: 'enviada', waMessageId: 'wamid.RETOMADA' };
    },
  };
  await enviarMensagem(db, m.id, { canal, relogio });
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0]!.nome, 'retomada_2');
  assert.deepEqual(enviados[0]!.parametros, { nome: 'Ana', produto: 'Residencial Teste' });
  const [enviada] = (await mensagensDa(pool, conversaId, 'saida')).filter((x) => x.origem === 'template');
  assert.equal(enviada.status, 'enviada');
});

test('a lista de retomadas só vale com prazos crescentes e com template acima de 24 horas', () => {
  const ok = [
    { prazoMinutos: 20 * 60, template: null, orientacao: 'Retomar.' },
    { prazoMinutos: 3 * 24 * 60, template: 'retomada_2', orientacao: null },
  ];
  assert.deepEqual(validarRetomadas(ok), []);
  assert.deepEqual(validarRetomadas([]), []);
  assert.deepEqual(validarRetomadas([{ prazoMinutos: 25 * 60, template: null, orientacao: null }]), [
    { ordem: 1, problema: 'template_obrigatorio' },
  ]);
  assert.deepEqual(validarRetomadas([ok[1]!, ok[0]!]), [{ ordem: 2, problema: 'prazo_fora_de_ordem' }]);
  assert.deepEqual(validarRetomadas([{ prazoMinutos: 0, template: null, orientacao: null }]), [
    { ordem: 1, problema: 'prazo_invalido' },
  ]);
});
