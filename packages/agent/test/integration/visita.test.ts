// Etapa 4 dos modelos de atendimento, do convite ao pós-visita: a agente pergunta quando o lead
// pode ir e passa ao especialista, que marca a visita pelo painel e devolve a conversa. Daí em
// diante a agente cuida dos lembretes e do que o lead conta da visita.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../domain/test/integration/banco.ts';
import {
  criarCanal,
  receberTexto,
  conversaDoLead,
  mensagensDa,
  turnsDa,
} from '../../../domain/test/integration/conversa.ts';
import { ctxAdmin } from '../../../domain/test/integration/painel/apoio.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  lerModelosDeAtendimento,
  agendarEnviosDeVisita,
  agendarRetomadas,
  marcarVisitaPeloPainel,
  devolverAoAgente,
  alterarVisitaPeloPainel,
  type ModelosDeAtendimento,
  type TurnoEmCurso,
} from '@thrust/domain';
import { rodarAgente, modeloRoteirizado, type PassoRoteiro } from '../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const HORA = 3600_000;
// Terça-feira, 01/12/2026, 9h em São Paulo. A visita fica para o sábado, às 10h.
const T0 = new Date('2026-12-01T12:00:00Z');
const SABADO_10H = new Date('2026-12-05T10:00:00-03:00');
const lidos = lerModelosDeAtendimento(new URL('../../../domain/test/unit/atendimento/modelos/', import.meta.url));
const TESTE = lidos.get('teste')!;
/** O modelo de teste com a ferramenta do relato da visita, que o MCMV tem. */
const modelos: ModelosDeAtendimento = new Map([
  [
    'teste',
    {
      ...TESTE,
      definicao: { ...TESTE.definicao, ferramentas: [...TESTE.definicao.ferramentas, 'registrarResultadoVisita'] },
    },
  ],
]);
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let turno: TurnoEmCurso;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  const { produtoId } = await criarCanal(pool);
  await pool.query(
    `UPDATE "Produtos" SET "modeloAtendimento" = 'teste', endereco = 'Rua das Flores, 10' WHERE id = $1`,
    [produtoId],
  );
  // O produto recebe visita todos os dias, das 9h às 18h.
  await pool.query(
    `INSERT INTO "JanelasVisita" (id, "produtoId", "diaSemana", "horaInicio", "horaFim", "updatedAt")
     SELECT gen_random_uuid(), $1, dia, '09:00', '18:00', now() FROM generate_series(0, 6) AS dia`,
    [produtoId],
  );
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi, quero saber do apartamento');
  conversaId = (await conversaDoLead(pool)).id;
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, produtoId]);
  await pegarTurno();
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function pegarTurno() {
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego, 'deveria haver um turno pendente');
  turno = { turnId: pego.id, workerId: 'A' };
}
async function rodar(roteiro: PassoRoteiro[]) {
  const modelo = modeloRoteirizado(roteiro);
  const fim = await rodarAgente({ db, modelo, relogio, modelos }, turno);
  const chamadas = await pool.query(
    `SELECT tool, result FROM "ToolCalls" WHERE "turnId" = $1 ORDER BY "createdAt", id`,
    [turno.turnId],
  );
  return { fim, modelo, chamadas: chamadas.rows as { tool: string; result: Record<string, unknown> }[] };
}
const irPara = (data: Date) => relogio.avancar(data.getTime() - relogio.agora().getTime());
const leadEscreve = async (texto: string) => {
  await receberTexto(db, relogio, texto);
  await pegarTurno();
};
const saidas = async () => (await mensagensDa(pool, conversaId, 'saida')).map((m) => m.texto);
const nomes = (tools: { nome: string }[]) => tools.map((t) => t.nome);
const contextoDe = (pedido: { entrada: { tipo: string; texto?: string }[] }) => {
  const item = pedido.entrada.find((i) => i.tipo === 'mensagem' && i.texto?.startsWith('# Contexto do turno'));
  return JSON.parse(item!.texto!.replace('# Contexto do turno\n\n', ''));
};
const registrar = (objetivo: string, valor: string): PassoRoteiro => [
  { nome: 'registrarResposta', argumentos: { objetivo, valor } },
];

test('do convite à visita marcada pelo especialista, com o lembrete da véspera e o pós-visita pela agente', async () => {
  // A agente coleta tudo, inclusive quando o lead pode ir, e passa ao especialista.
  await rodar([
    registrar('nome', 'Ana'),
    registrar('moradia', 'aluguel'),
    registrar('renda', 'ate_4000'),
    registrar('convite', 'sábado de manhã'),
    [{ nome: 'transferirParaHumano', argumentos: { motivo: 'confirmar_horario', mensagem: 'Já te transfiro, Ana.' } }],
    [],
  ]);
  assert.equal((await conversaDoLead(pool)).status, 'com_humano');

  // O especialista marca a visita pelo painel e devolve a conversa.
  const ctx = await ctxAdmin(db, relogio);
  const marcada = await marcarVisitaPeloPainel(db, ctx, { conversaId, horario: SABADO_10H }, relogio);
  assert.ok(marcada.ok);
  assert.ok((await devolverAoAgente(db, ctx, conversaId, relogio)).ok);

  // O lead escreve depois: a agente responde sem refazer perguntas e sem passar a conversa de novo.
  irPara(new Date('2026-12-03T22:00:00Z'));
  await leadEscreve('obrigada!');
  const depois = await rodar([[{ nome: 'responder', argumentos: { texto: 'Imagina, Ana! Até sábado.' } }], []]);
  const antes = contextoDe(depois.modelo.pedidos[0]!);
  assert.equal(antes.atendimento.objetivoDaVez, null);
  assert.equal(antes.atendimento.passagem, null);
  assert.equal(antes.visitaEmFoco.id, marcada.visitaId);
  assert.ok(!nomes(depois.modelo.pedidos[0]!.tools).includes('registrarResultadoVisita'));
  assert.equal((await conversaDoLead(pool)).status, 'ativa');

  // Na véspera, o lembrete é um turno da agente, com a orientação da definição.
  irPara(new Date(SABADO_10H.getTime() - 24 * HORA));
  await agendarEnviosDeVisita(db, relogio);
  assert.deepEqual((await turnsDa(pool, conversaId)).at(-1)?.trigger, 'confirmacao');
  await pegarTurno();
  const LEMBRETE = 'Oi, Ana! Amanhã, às 10h, é a sua visita, na Rua das Flores, 10. Se puder, leve os documentos.';
  const vespera = await rodar([
    [{ nome: 'responder', argumentos: { texto: 'Oi, Ana! Sua visita está marcada para amanhã, às 10h.' } }],
    [{ nome: 'responder', argumentos: { texto: LEMBRETE } }],
    [],
  ]);
  assert.deepEqual(contextoDe(vespera.modelo.pedidos[0]!).motivoDoTurno, {
    tipo: 'confirmacao',
    visitaId: marcada.visitaId,
    orientacao: 'Diga como chegar e recomende levar os documentos.',
    falaExemplo: 'Amanhã é a visita de vocês!',
  });
  // "Marcada" é palavra do especialista: a agente reescreve.
  assert.equal(vespera.chamadas[0]!.result.codigo, 'fora_do_modelo');
  assert.equal((await saidas()).at(-1), LEMBRETE);

  // Duas horas antes, o segundo lembrete, com a orientação dele.
  // O lead confirma à noite: a janela de 24 h segue aberta até depois da visita.
  irPara(new Date('2026-12-04T23:00:00Z'));
  await leadEscreve('confirmo!');
  await rodar([[{ nome: 'responder', argumentos: { texto: 'Combinado, Ana!' } }], []]);
  irPara(new Date(SABADO_10H.getTime() - 2 * HORA));
  await agendarEnviosDeVisita(db, relogio);
  await pegarTurno();
  const duasHoras = await rodar([[{ nome: 'responder', argumentos: { texto: 'Ana, sua visita é às 10h!' } }], []]);
  assert.deepEqual(contextoDe(duasHoras.modelo.pedidos[0]!).motivoDoTurno, {
    tipo: 'lembrete',
    visitaId: marcada.visitaId,
    orientacao: 'Lembre o horário e o endereço.',
  });

  // Depois da visita, a agente pergunta como foi e registra o que o lead conta.
  irPara(new Date(SABADO_10H.getTime() + HORA));
  await agendarEnviosDeVisita(db, relogio);
  await pegarTurno();
  const pos = await rodar([[{ nome: 'responder', argumentos: { texto: 'Oi, Ana! Como foi a visita?' } }], []]);
  assert.equal(contextoDe(pos.modelo.pedidos[0]!).motivoDoTurno.tipo, 'verificacao');
  assert.ok(nomes(pos.modelo.pedidos[0]!.tools).includes('registrarResultadoVisita'));
  assert.ok(!nomes(pos.modelo.pedidos[0]!.tools).includes('agendarVisita'));
});

test('com visita marcada, a agente não retoma as perguntas; remarcar é do especialista, e cancelada a visita o roteiro volta', async () => {
  // O lead tem casa própria: a conversa vai ao especialista antes da renda e do convite.
  await rodar([
    registrar('nome', 'Ana'),
    registrar('moradia', 'propria'),
    [{ nome: 'transferirParaHumano', argumentos: { motivo: 'imovel_proprio', mensagem: 'Já te transfiro, Ana.' } }],
    [],
  ]);
  const ctx = await ctxAdmin(db, relogio);
  const marcada = await marcarVisitaPeloPainel(db, ctx, { conversaId, horario: SABADO_10H }, relogio);
  assert.ok(marcada.ok);
  assert.ok((await devolverAoAgente(db, ctx, conversaId, relogio)).ok);

  // Faltam a renda e o convite, mas com visita a agente não pergunta mais.
  irPara(new Date('2026-12-02T15:00:00Z'));
  await leadEscreve('preciso mudar o dia da visita');
  const comVisita = await rodar([
    [
      {
        nome: 'transferirParaHumano',
        argumentos: { motivo: 'remarcar_visita', mensagem: 'Claro, Ana! Já te transfiro.' },
      },
    ],
    [],
  ]);
  const pedido = comVisita.modelo.pedidos[0]!;
  assert.equal(contextoDe(pedido).atendimento.objetivoDaVez, null);
  assert.deepEqual(contextoDe(pedido).atendimento.pendentes, []);
  assert.ok(!nomes(pedido.tools).includes('registrarResposta'));
  assert.equal(comVisita.chamadas[0]!.result.ok, true);
  assert.equal((await conversaDoLead(pool)).status, 'com_humano');

  // O especialista cancela a visita e devolve: o roteiro volta de onde parou.
  const cancelada = await alterarVisitaPeloPainel(db, ctx, { visitaId: marcada.visitaId, acao: 'cancelar' }, relogio);
  assert.ok(cancelada.ok);
  assert.ok((await devolverAoAgente(db, ctx, conversaId, relogio)).ok);
  relogio.avancar(60_000);
  await leadEscreve('vamos ver outro dia então');
  const semVisita = await rodar([[{ nome: 'responder', argumentos: { texto: 'Combinado, Ana!' } }], []]);
  assert.equal(contextoDe(semVisita.modelo.pedidos[0]!).atendimento.objetivoDaVez.chave, 'renda');
  assert.ok(nomes(semVisita.modelo.pedidos[0]!.tools).includes('registrarResposta'));
});

test('com a janela fechada a véspera sai por template, e a orientação do lembrete vai na resposta ao lead', async () => {
  await rodar([
    registrar('nome', 'Ana'),
    registrar('moradia', 'aluguel'),
    registrar('renda', 'ate_4000'),
    registrar('convite', 'sábado de manhã'),
    [{ nome: 'transferirParaHumano', argumentos: { motivo: 'confirmar_horario', mensagem: 'Já te transfiro, Ana.' } }],
    [],
  ]);
  const ctx = await ctxAdmin(db, relogio);
  const marcada = await marcarVisitaPeloPainel(db, ctx, { conversaId, horario: SABADO_10H }, relogio);
  assert.ok(marcada.ok);
  assert.ok((await devolverAoAgente(db, ctx, conversaId, relogio)).ok);
  const { waAccountId } = await conversaDoLead(pool);
  await pool.query(
    `INSERT INTO "Templates" (id, "waAccountId", nome, idioma, categoria, corpo, "statusAprovacao", finalidade, "updatedAt")
     VALUES (gen_random_uuid(), $1, 'visita_confirmacao', 'pt_BR', 'UTILITY', 'Oi, {{nome}}! Sua visita é amanhã, às {{hora}}. Você confirma?', 'aprovado', 'confirmacao', now())`,
    [waAccountId],
  );

  // O lead não escreve desde terça: na sexta a janela de 24 h está fechada, e sai o template.
  irPara(new Date(SABADO_10H.getTime() - 24 * HORA));
  await agendarEnviosDeVisita(db, relogio);
  assert.equal((await saidas()).at(-1), 'Oi, Ana! Sua visita é amanhã, às 10h. Você confirma?');

  // O template não diz como chegar nem o que levar: quando o lead responde, a agente completa.
  relogio.avancar(HORA);
  await leadEscreve('confirmo');
  const resposta = await rodar([
    [{ nome: 'responder', argumentos: { texto: 'Combinado, Ana! Se puder, leve os documentos.' } }],
    [],
  ]);
  const contexto = contextoDe(resposta.modelo.pedidos[0]!);
  assert.equal(contexto.motivoDoTurno.tipo, 'mensagem_lead');
  assert.deepEqual(contexto.lembreteDaVisita, {
    quando: 'vespera',
    orientacao: 'Diga como chegar e recomende levar os documentos.',
    falaExemplo: 'Amanhã é a visita de vocês!',
  });

  // Dito uma vez, não volta no turno seguinte.
  relogio.avancar(60_000);
  await leadEscreve('obrigada');
  const seguinte = await rodar([[{ nome: 'responder', argumentos: { texto: 'Até amanhã, Ana!' } }], []]);
  assert.equal(contextoDe(seguinte.modelo.pedidos[0]!).lembreteDaVisita, undefined);
});

test('a retomada com a janela aberta é um turno da agente, com a orientação configurada para ela', async () => {
  await pool.query(
    `INSERT INTO "Retomadas" (id, modelo, ordem, "prazoMinutos", orientacao, "updatedAt")
     VALUES (gen_random_uuid(), 'teste', 1, 180, 'Retomar a dúvida que ficou aberta.', now())`,
  );
  await rodar([
    registrar('nome', 'Ana'),
    registrar('moradia', 'aluguel'),
    registrar('renda', 'ate_4000'),
    [{ nome: 'responder', argumentos: { texto: 'Vamos ver um dia para a visita, Ana?' } }],
    [],
  ]);
  // Três horas sem resposta: o Agendador cria o turno, e a agente escreve.
  relogio.avancar(3 * HORA);
  await agendarRetomadas(db, relogio);
  await pegarTurno();
  const retomada = await rodar([[{ nome: 'responder', argumentos: { texto: 'Oi, Ana! Ficou alguma dúvida?' } }], []]);
  assert.deepEqual(contextoDe(retomada.modelo.pedidos[0]!).motivoDoTurno, {
    tipo: 'nudge',
    orientacao: 'Retomar a dúvida que ficou aberta.',
  });
  assert.equal((await saidas()).at(-1), 'Oi, Ana! Ficou alguma dúvida?');
});
