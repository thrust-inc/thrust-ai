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
// Segunda-feira, 30/11/2026, 12h em São Paulo. O Jardim Aurora recebe de segunda a sábado, das 9h às 18h.
const T0 = new Date('2026-11-30T15:00:00Z');
const USO = { tokensEntrada: 10, tokensSaida: 5, tokensCacheLido: 0, tokensCacheGravado: 0 };
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let leadId: string;
let aurora: string;
let turno: TurnoEmCurso;
const um = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  const arquivo = JSON.parse(
    readFileSync(new URL('../../../domain/test/catalogo/ficticio-jardim-aurora.json', import.meta.url), 'utf8'),
  );
  aurora = (await importarProduto(db, lerArquivoProduto(arquivo), relogio)).produtoId;
  await receberTexto(db, relogio, 'oi, quero visitar');
  const c = await conversaDoLead(pool);
  conversaId = c.id;
  leadId = c.leadId;
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, aurora]);
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** Roda um turno em que o modelo chama uma tool e devolve o que a tool respondeu. */
async function chamar(nome: string, argumentos: Record<string, unknown>) {
  const modelo = modeloRoteirizado([[{ nome, argumentos }], []], { nome: 'modelo-falso', uso: USO });
  await rodarAgente({ db, modelo, relogio }, turno);
  const { rows } = await pool.query(`SELECT result FROM "ToolCalls" WHERE "turnId" = $1 AND tool = $2`, [
    turno.turnId,
    nome,
  ]);
  return { resultado: rows[0]?.result, modelo };
}
async function visita(deslocamentoMs: number, status = 'agendada') {
  return (
    await um(
      `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", status, "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now()) RETURNING id`,
      [leadId, aurora, conversaId, new Date(T0.getTime() + deslocamentoMs), status],
    )
  ).id as string;
}

test('parametro_invalido: tool fora do perfil, que o modelo nem recebe', async () => {
  const { resultado, modelo } = await chamar('alterarVisita', { visitaId: crypto.randomUUID(), acao: 'cancelar' });
  assert.equal(resultado.codigo, 'parametro_invalido');
  assert.ok(
    !modelo.pedidos[0]!.tools.some((t) => t.nome === 'alterarVisita'),
    'sem visita futura, a tool não é oferecida',
  );
});

test('parametro_invalido: argumento com o tipo errado', async () => {
  const { resultado } = await chamar('agendarVisita', { horario: 123, nomeCompleto: 'Ana' });
  assert.equal(resultado.codigo, 'parametro_invalido');
});

test('janela_fechada: responder com a janela de 24 h fechada', async () => {
  await pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
    conversaId,
    new Date(T0.getTime() - 25 * 3600_000),
  ]);
  const { resultado } = await chamar('responder', { texto: 'oi' });
  assert.equal(resultado.codigo, 'janela_fechada');
});

test('assunto_reservado: a mensagem com termo vetado do produto não é enviada', async () => {
  await pool.query(`UPDATE "Produtos" SET "assuntosReservados" = $2::jsonb WHERE id = $1`, [
    aurora,
    JSON.stringify([
      {
        assunto: 'lotes',
        saber: 'Há lotes com regra própria.',
        dizer: 'Diga que o consultor mostra.',
        termos: ['lote social'],
      },
    ]),
  ]);
  const { resultado } = await chamar('responder', { texto: 'Temos unidades de Lote Social também.' });
  assert.equal(resultado.codigo, 'assunto_reservado');
  assert.match(resultado.orientacao, /não foi enviada/);
  assert.match(resultado.orientacao, /Diga que o consultor mostra\./);
  const { rows } = await pool.query(`SELECT 1 FROM "Mensagens" WHERE "conversaId" = $1 AND direcao = 'saida'`, [
    conversaId,
  ]);
  assert.equal(rows.length, 0);
});

test('assunto_reservado: sem termo vetado, a mensagem sai', async () => {
  await pool.query(`UPDATE "Produtos" SET "assuntosReservados" = $2::jsonb WHERE id = $1`, [
    aurora,
    JSON.stringify([{ assunto: 'lotes', saber: 'x', dizer: 'y', termos: ['lote social'] }]),
  ]);
  const { resultado } = await chamar('responder', { texto: 'Temos lotes de vários tamanhos.' });
  assert.equal(resultado.ok, true);
});

test('assunto_reservado: o aviso da passagem com termo vetado é recusado, e a conversa não vai para a equipe (A39)', async () => {
  await pool.query(`UPDATE "Produtos" SET "assuntosReservados" = $2::jsonb WHERE id = $1`, [
    aurora,
    JSON.stringify([{ assunto: 'lotes', saber: 'x', dizer: 'y', termos: ['lote social'] }]),
  ]);
  const { resultado } = await chamar('transferirParaHumano', {
    motivo: 'reclamacao',
    mensagem: 'Alguém da equipe continua com você e explica o Lote Social.',
  });
  assert.equal(resultado.codigo, 'assunto_reservado');
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

test('parametro_invalido: transferirParaHumano sem a mensagem ao lead (A39)', async () => {
  const { resultado } = await chamar('transferirParaHumano', { motivo: 'reclamacao' });
  assert.equal(resultado.codigo, 'parametro_invalido');
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

test('transferirParaHumano passa a conversa e envia a mensagem ao lead (A39)', async () => {
  const { resultado, modelo } = await chamar('transferirParaHumano', {
    motivo: 'reclamacao',
    mensagem: 'Vou chamar alguém da equipe para continuar com você por aqui.',
  });
  assert.deepEqual([resultado.ok, resultado.mensagemEnviada], [true, true]);
  assert.match(resultado.orientacao, /não chame responder/i);
  assert.equal((await conversaDoLead(pool)).status, 'com_humano');
  const schema = modelo.pedidos[0]!.tools.find((t) => t.nome === 'transferirParaHumano')!.parametros;
  assert.deepEqual(schema.required, ['motivo', 'mensagem']);
});

test('opt_out: mensagem iniciada pela Thrust com opt-out', async () => {
  await pool.query(`UPDATE "Turns" SET trigger = 'nudge' WHERE id = $1`, [turno.turnId]);
  await pool.query(`UPDATE "Conversas" SET "dataOptOut" = $2 WHERE id = $1`, [conversaId, T0]);
  const { resultado } = await chamar('responder', { texto: 'ainda tem interesse?' });
  assert.equal(resultado.codigo, 'opt_out');
});

test('nao_qualificado: agendar sem o lead qualificado no produto', async () => {
  const { resultado } = await chamar('agendarVisita', {
    horario: '2026-12-03T10:00:00-03:00',
    nomeCompleto: 'Ana Souza',
  });
  assert.equal(resultado.codigo, 'nao_qualificado');
});

test('horario_indisponivel: agendar fora da janela', async () => {
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'qualificado', now())`,
    [leadId, aurora],
  );
  const { resultado } = await chamar('agendarVisita', {
    horario: '2026-12-06T10:00:00-03:00',
    nomeCompleto: 'Ana Souza',
  });
  assert.equal(resultado.codigo, 'horario_indisponivel');
});

test('visita_nao_encontrada: alterar uma visita que não é do lead', async () => {
  await visita(72 * 3600_000);
  const { resultado } = await chamar('alterarVisita', { visitaId: crypto.randomUUID(), acao: 'cancelar' });
  assert.equal(resultado.codigo, 'visita_nao_encontrada');
});

test('fora_do_horario: relatar o resultado de uma visita que ainda não aconteceu', async () => {
  await visita(-48 * 3600_000, 'realizada');
  await pool.query(`UPDATE "Visitas" SET "produtoId" = $1`, [(await criarOutroProduto()).id]);
  const futura = await visita(72 * 3600_000);
  const { resultado } = await chamar('registrarResultadoVisita', { visitaId: futura, resultado: 'realizada' });
  assert.equal(resultado.codigo, 'fora_do_horario');
});

async function criarOutroProduto() {
  return um(
    `INSERT INTO "Produtos" (id, "tenantId", nome, "financiamentosAceitos", "regioesAtendidas", "updatedAt")
     SELECT gen_random_uuid(), "tenantId", 'Outro', '{}', '{}', now() FROM "Produtos" LIMIT 1 RETURNING id`,
  );
}

test('o caminho feliz: qualificar, marcar o interesse e agendar pelas tools', async () => {
  const roteiro = modeloRoteirizado(
    [
      [
        {
          nome: 'registrarQualificacao',
          argumentos: {
            finalidade: 'morar',
            formaPagamento: 'financiado',
            faixaRenda: 'de_3_a_8_sm',
            regioes: ['Zona Sul'],
            nivelIntencao: 'alto',
          },
        },
      ],
      [{ nome: 'marcarQualificado', argumentos: { interesse: 'real', sinais: ['prazo', 'recursos'] } }],
      [{ nome: 'agendarVisita', argumentos: { horario: '2026-12-03T10:00:00-03:00', nomeCompleto: 'Ana Souza' } }],
      [],
    ],
    { nome: 'modelo-falso', uso: USO },
  );
  const r = await rodarAgente({ db, modelo: roteiro, relogio }, turno);
  assert.equal(r.status, 'ok');
  const { rows } = await pool.query(`SELECT tool, result FROM "ToolCalls" WHERE "turnId" = $1 ORDER BY "createdAt"`, [
    turno.turnId,
  ]);
  assert.deepEqual(
    rows.map((x) => [x.tool, x.result.ok]),
    [
      ['registrarQualificacao', true],
      ['marcarQualificado', true],
      ['agendarVisita', true],
    ],
  );
  assert.equal(rows[0].result.status, 'em_andamento');
  assert.ok(!('enquadramento' in rows[0].result), 'o enquadramento não volta ao modelo (A21)');
  assert.equal(rows[1].result.status, 'qualificado');
  assert.equal(rows[2].result.dataHora, '2026-12-03T10:00:00-03:00');
  assert.equal((await um(`SELECT status FROM "Visitas"`)).status, 'agendada');
});

test('registrarQualificacao num produto de outra busca troca o produto ativo da conversa', async () => {
  const arquivo = JSON.parse(
    readFileSync(new URL('../../../domain/test/catalogo/ficticio-mirante-do-rio.json', import.meta.url), 'utf8'),
  );
  const mirante = (await importarProduto(db, lerArquivoProduto(arquivo), relogio)).produtoId;
  const { resultado } = await chamar('registrarQualificacao', { produtoId: mirante, prazoMeses: 6 });
  assert.ok(resultado.ok);
  assert.equal((await conversaDoLead(pool)).produtoAtivoId, mirante);
});

test('registrarQualificacao devolve a marcação removida com o que falta e a visita mantida', async () => {
  await pool.query(
    `INSERT INTO "DadosLead" (id, "leadId", finalidade, "formaPagamento", "rendaMinSm", "rendaMaxSm", regioes, "updatedAt")
     VALUES (gen_random_uuid(), $1, 'morar', 'financiado', 3, 8, '{Zona Sul}', now())`,
    [leadId],
  );
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "sinaisInteresse", "dataMarcacaoInteresse", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'qualificado', '{prazo,recursos}', now(), now())`,
    [leadId, aurora],
  );
  await visita(72 * 3600_000);
  const { resultado } = await chamar('registrarQualificacao', { regioes: ['Zona Norte'] });
  assert.ok(resultado.ok);
  assert.equal(resultado.status, 'desqualificado');
  assert.deepEqual(resultado.marcacaoRemovida, [
    {
      produtoId: aurora,
      produto: 'Jardim Aurora',
      status: 'desqualificado',
      camposFaltando: [],
      requisitoNaoAtendido: 'regiao',
      requisitoContornavel: false,
      visitaMantida: true,
    },
  ]);
});

test('registrarQualificacao sem marcação removida não traz o campo', async () => {
  const { resultado } = await chamar('registrarQualificacao', { finalidade: 'morar' });
  assert.ok(resultado.ok);
  assert.ok(!('marcacaoRemovida' in resultado));
});

/** Roda um turno em que o modelo chama as tools em sequência e devolve o que cada uma respondeu. */
async function chamarEmSequencia(chamadas: { nome: string; argumentos: Record<string, unknown> }[]) {
  const modelo = modeloRoteirizado([...chamadas.map((c) => [c]), []], { nome: 'modelo-falso', uso: USO });
  await rodarAgente({ db, modelo, relogio }, turno);
  const { rows } = await pool.query(`SELECT result FROM "ToolCalls" WHERE "turnId" = $1 ORDER BY "createdAt", id`, [
    turno.turnId,
  ]);
  return rows.map((r) => r.result);
}

test('consultarProduto com planta consulta o preço dela, no lugar do tema (A29)', async () => {
  const [comPlanta, semPlanta] = await chamarEmSequencia([
    { nome: 'consultarProduto', argumentos: { tema: 'preco', planta: '2 dormitórios com varanda' } },
    { nome: 'consultarProduto', argumentos: { tema: 'preco' } },
  ]);
  assert.equal(comPlanta.ok, true);
  assert.equal(comPlanta.tipo, 'preco_planta');
  assert.equal(comPlanta.planta, '2 dormitórios com varanda');
  // Sem saber nada do lead, o preço da planta não sai: vale a regra geral, de uma informação em troca.
  assert.equal(comPlanta.opcoes, null);
  assert.equal(comPlanta.falta.length, 1);
  assert.equal(semPlanta.tipo, 'tema', 'sem planta, o tema de preço traz só o "a partir de" do produto');
});

const rendaDoLead = () =>
  um(
    `SELECT renda::float AS renda, "rendaMinSm"::float AS min, "rendaMaxSm"::float AS max, "rendaRecusada" AS recusada
     FROM "DadosLead" WHERE "leadId" = $1`,
    [leadId],
  );

test('registrarQualificacao aceita a renda em reais (A29)', async () => {
  const { resultado } = await chamar('registrarQualificacao', { rendaMensal: 8000 });
  assert.equal(resultado.ok, true);
  assert.match(
    resultado.orientacao,
    /consultarProduto/,
    'com a renda, o preço que o lead esperava pode ser consultado',
  );
  assert.deepEqual(await rendaDoLead(), { renda: 8000, min: null, max: null, recusada: false });
});

test('registrarQualificacao aceita a renda em salários mínimos, e a resposta nova apaga a antiga (A29)', async () => {
  const resultados = await chamarEmSequencia([
    { nome: 'registrarQualificacao', argumentos: { rendaMensal: 8000 } },
    { nome: 'registrarQualificacao', argumentos: { rendaSalariosMinimos: 7 } },
  ]);
  assert.deepEqual(
    resultados.map((r) => r.ok),
    [true, true],
  );
  assert.deepEqual(await rendaDoLead(), { renda: null, min: 7, max: 7, recusada: false });
});

test('registrarQualificacao com a faixa de recusa apaga a renda informada antes (A29)', async () => {
  await chamarEmSequencia([
    { nome: 'registrarQualificacao', argumentos: { rendaMensal: 8000 } },
    { nome: 'registrarQualificacao', argumentos: { faixaRenda: 'nao_informada' } },
  ]);
  assert.deepEqual(await rendaDoLead(), { renda: null, min: null, max: null, recusada: true });
});

test('enviarMidia: só mídia da biblioteca do produto ativo, com a mensagem pendente', async () => {
  const midia = await um(
    `INSERT INTO "Midias" (id, direcao, "produtoId", tipo, descricao, "storageKey", "updatedAt")
     VALUES (gen_random_uuid(), 'enviada', $1, 'imagem', 'Planta do 2 dormitórios', 'aurora/planta.png', now()) RETURNING id`,
    [aurora],
  );
  const { resultado } = await chamar('enviarMidia', { midiaId: midia.id });
  assert.ok(resultado.ok);
  const msg = await um(`SELECT texto, status FROM "Mensagens" WHERE direcao = 'saida'`);
  assert.deepEqual(msg, { texto: 'Planta do 2 dormitórios', status: 'pendente' });
  assert.equal((await um(`SELECT count(*)::int AS n FROM "Midias" WHERE "mensagemId" IS NOT NULL`)).n, 1);
});

test('enviarMidia: mídia de outro produto é parametro_invalido', async () => {
  const outro = await criarOutroProduto();
  const midia = await um(
    `INSERT INTO "Midias" (id, direcao, "produtoId", tipo, "updatedAt") VALUES (gen_random_uuid(), 'enviada', $1, 'imagem', now()) RETURNING id`,
    [outro.id],
  );
  const { resultado } = await chamar('enviarMidia', { midiaId: midia.id });
  assert.equal(resultado.codigo, 'parametro_invalido');
});

test('registrarQualificacao grava se o lead tem imóvel próprio', async () => {
  const { resultado } = await chamar('registrarQualificacao', { possuiImovel: false });
  assert.ok(resultado.ok);
  assert.equal((await um(`SELECT "possuiImovel" FROM "DadosLead" WHERE "leadId" = $1`, [leadId])).possuiImovel, false);
});

test('registrarQualificacao recusa possuiImovel que não é true nem false', async () => {
  const { resultado } = await chamar('registrarQualificacao', { possuiImovel: 'sim' });
  assert.equal(resultado.ok, false);
  assert.equal(resultado.codigo, 'parametro_invalido');
});

/** O Jardim Aurora declara a região como impeditivo; estes casos a deixam contornável, o padrão. */
const regiaoContornavel = () =>
  pool.query(`UPDATE "Produtos" SET "criteriosQualificacao" = "criteriosQualificacao" - 'impeditivos' WHERE id = $1`, [
    aurora,
  ]);

test('registrarQualificacao devolve o requisito contornável sem desqualificar', async () => {
  await regiaoContornavel();
  const { resultado } = await chamar('registrarQualificacao', { regioes: ['Zona Norte'] });
  assert.ok(resultado.ok);
  assert.equal(resultado.status, 'em_andamento');
  assert.equal(resultado.requisitoNaoAtendido, 'regiao');
  assert.equal(resultado.requisitoContornavel, true);
});

test('registrarQualificacao com semContorno desqualifica pelo requisito contornável', async () => {
  await regiaoContornavel();
  await pool.query(
    `INSERT INTO "DadosLead" (id, "leadId", regioes, "updatedAt") VALUES (gen_random_uuid(), $1, '{Zona Norte}', now())`,
    [leadId],
  );
  const { resultado } = await chamar('registrarQualificacao', { semContorno: ['regiao'] });
  assert.ok(resultado.ok);
  assert.equal(resultado.status, 'desqualificado');
  assert.equal(resultado.requisitoContornavel, false);
});

test('registrarQualificacao recusa semContorno com requisito desconhecido', async () => {
  const { resultado } = await chamar('registrarQualificacao', { semContorno: ['renda'] });
  assert.equal(resultado.codigo, 'parametro_invalido');
});
