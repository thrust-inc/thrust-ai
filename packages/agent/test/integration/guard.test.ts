import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../../../domain/test/integration/banco.ts';
import {
  criarCanal,
  receberTexto,
  conversaDoLead,
  conduzirConversa,
} from '../../../domain/test/integration/conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  lerArquivoProduto,
  importarProduto,
  lerDefinicaoModelo,
  TOOLS_DO_AGENTE,
  type TurnoEmCurso,
} from '@thrust/domain';
import { rodarAgente, modeloRoteirizado } from '../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Segunda-feira, 30/11/2026, 12h em São Paulo. O Jardim Aurora recebe de segunda a sábado, das 9h às 18h.
const T0 = new Date('2026-11-30T15:00:00Z');
// Modelo de teste com todas as tools liberadas e sem travas de ferramenta: aqui se testa a recusa de
// cada tool pelo DOMAIN, e não o que o motor libera.
const MODELOS = (() => {
  const arquivo = JSON.parse(
    readFileSync(new URL('../../../domain/test/unit/atendimento/modelos/teste.json', import.meta.url), 'utf8'),
  );
  arquivo.ferramentas = TOOLS_DO_AGENTE.filter((t) => t !== 'registrarResposta');
  arquivo.travas = arquivo.travas.filter((t: { ferramenta?: string }) => !t.ferramenta);
  return new Map([['teste', { definicao: lerDefinicaoModelo(arquivo), versao: 'teste@completo' }]]);
})();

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
  await conduzirConversa(pool);
  const c = await conversaDoLead(pool);
  conversaId = c.id;
  leadId = c.leadId;
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, aurora]);
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $1`, [aurora]);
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
  await rodarAgente({ db, modelos: MODELOS, modelo, relogio }, turno);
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
    motivo: 'pediu_pessoa',
    mensagem: 'Alguém da equipe continua com você e explica o Lote Social.',
  });
  assert.equal(resultado.codigo, 'assunto_reservado');
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

test('parametro_invalido: transferirParaHumano sem a mensagem ao lead (A39)', async () => {
  const { resultado } = await chamar('transferirParaHumano', { motivo: 'pediu_pessoa' });
  assert.equal(resultado.codigo, 'parametro_invalido');
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

test('transferirParaHumano passa a conversa e envia a mensagem ao lead (A39)', async () => {
  const { resultado, modelo } = await chamar('transferirParaHumano', {
    motivo: 'pediu_pessoa',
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
