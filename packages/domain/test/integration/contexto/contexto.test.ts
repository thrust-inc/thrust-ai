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
  definirPerfilComprador,
  gravarDadosLead,
  marcarInteresse,
  montarContextoTurno,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Terça-feira, 01/12/2026, 2h10 UTC: ainda segunda-feira em São Paulo e em Manaus.
const AGORA = new Date('2026-12-01T02:10:00Z');
const relogio = relogioFixo(AGORA);
const arquivo = (nome: string) => lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto(nome), 'utf8')));
let mirante: string;
let leadId: string;
let conversaId: string;
const um = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  mirante = (await importarProduto(db, arquivo('ficticio-mirante-do-rio.json'), relogio)).produtoId;
  const wa = await um(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'w', 'p', now()) RETURNING id`,
  );
  leadId = (
    await um(
      `INSERT INTO "Leads" (id, telefone, "nomePerfil", "updatedAt") VALUES (gen_random_uuid(), '5511', 'Ana', now()) RETURNING id`,
    )
  ).id;
  conversaId = (
    await um(
      `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
      [leadId, wa.id],
    )
  ).id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const contexto = () => montarContextoTurno(db.cliente(CTX_AGENTE), conversaId, AGORA);

test('sem produto ativo: data e hora no fuso padrão, sem produto nem persona', async () => {
  const c = await contexto();
  assert.deepEqual(c.contexto.agora, {
    data: '2026-11-30',
    hora: '23:10',
    diaSemana: 'segunda-feira',
    fuso: 'America/Sao_Paulo',
  });
  assert.equal(c.contexto.produtoAtivo, null);
  assert.deepEqual(c.contexto.personas, []);
  assert.equal(c.contexto.personaDoAnuncio, null);
  assert.equal(c.contexto.personaDoLead, null);
  assert.equal(c.perfil.perfil, 'qualificar_agendar');
  // O nome do perfil do WhatsApp pode ser um apelido ou uma loja: não chega ao modelo como nome do lead.
  assert.ok(!('nome' in c.contexto.lead));
  assert.doesNotMatch(JSON.stringify(c.contexto), /Ana/);
});

test('com produto ativo: data e hora no fuso do produto, resumo, faixas e temas (A14)', async () => {
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, mirante]);
  const c = await contexto();
  assert.deepEqual(c.contexto.agora, {
    data: '2026-11-30',
    hora: '22:10',
    diaSemana: 'segunda-feira',
    fuso: 'America/Manaus',
  });
  const p = c.contexto.produtoAtivo!;
  assert.equal(p.id, mirante);
  assert.equal(p.nome, 'Mirante do Rio');
  assert.deepEqual(
    p.faixasRenda.map((f) => f.codigo),
    ['ate_10_sm', 'de_10_a_20_sm', 'acima_20_sm', 'nao_informada'],
  );
  assert.ok(p.temas.includes('custos'));
  assert.ok(
    p.itens.every((i) => i.resposta !== null || i.detalhes),
    'só itens com texto',
  );
  assert.deepEqual(
    c.contexto.personas.map((x) => x.codigo),
    ['padrao', 'executivo_transferido', 'investidor_temporada'],
  );
  assert.equal(c.contexto.personaDoLead, null);
  assert.equal(c.produtoAtivoId, mirante);
});

test('o contexto traz os assuntos reservados do produto', async () => {
  const reservado = { assunto: 'lotes', saber: 'Há lotes com regra própria.', dizer: 'O consultor mostra.' };
  await pool.query(`UPDATE "Produtos" SET "assuntosReservados" = $2::jsonb WHERE id = $1`, [
    mirante,
    JSON.stringify([{ ...reservado, termos: ['lote social'] }]),
  ]);
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, mirante]);
  assert.deepEqual((await contexto()).contexto.produtoAtivo!.reservado, [reservado]);
});

test('política com instrução da persona vem no contexto mesmo quando é reativa (A26)', async () => {
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, mirante]);
  const politicas = async () =>
    (await contexto()).contexto.produtoAtivo!.itens.filter((i) => i.tipo === 'politica').map((i) => i.tema);

  // Sem instrução de nenhuma persona, a composição de renda (reativa) fica fora do resumo.
  await pool.query(`UPDATE "PerfisComprador" SET "instrucoesPorPolitica" = NULL WHERE "produtoId" = $1`, [mirante]);
  assert.ok(!(await politicas()).includes('composicao_renda'));

  await pool.query(`UPDATE "PerfisComprador" SET "instrucoesPorPolitica" = $2 WHERE "produtoId" = $1 AND padrao`, [
    mirante,
    { composicao_renda: 'Incentive a somar rendas.', vagas: 'Diga que toda unidade tem vaga.' },
  ]);
  const itens = (await contexto()).contexto.produtoAtivo!.itens.filter((i) => i.tipo === 'politica');
  const composicao = itens.find((i) => i.tema === 'composicao_renda');
  assert.equal(composicao?.resposta, 'Neste empreendimento, o financiamento considera a renda de uma pessoa só.');
  // Política sem resposta também vem, marcada, para o agente não seguir a persona.
  const vagas = itens.find((i) => i.tema === 'vagas');
  assert.equal(vagas?.semResposta, true);
  assert.equal(itens.filter((i) => i.tema === 'locacao_temporada').length, 1, 'a proativa não se repete');
});

test('a persona do lead é a que o agente definiu no produto ativo; o anúncio não a define (A31)', async () => {
  const anuncio = await um(`SELECT id, "sourceId" FROM "AnunciosMeta" WHERE "sourceId" = 'ficticio-mirante-01'`);
  const atribuicao = await um(
    `INSERT INTO "AtribuicoesAnuncio" (id, "conversaId", "anuncioId", "sourceId", "dataReferral", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, now(), now()) RETURNING id`,
    [conversaId, anuncio.id, anuncio.sourceId],
  );
  await pool.query(`UPDATE "Conversas" SET "atribuicaoAtivaId" = $2 WHERE id = $1`, [conversaId, atribuicao.id]);
  let c = (await contexto()).contexto;
  assert.equal(c.personaDoAnuncio, 'investidor_temporada');
  assert.equal(c.personaDoLead, null, 'vir pelo anúncio não define a persona do lead');

  const definir = (perfil: string) =>
    db
      .cliente(CTX_AGENTE)
      .$transaction((t) => definirPerfilComprador(t, { leadId, produtoId: mirante, perfil }, relogio));
  assert.ok((await definir('executivo_transferido')).ok);
  c = (await contexto()).contexto;
  assert.equal(c.personaDoLead, 'executivo_transferido');
  assert.equal(c.personaDoAnuncio, 'investidor_temporada', 'o dado do anúncio continua');

  await pool.query(`UPDATE "PerfisComprador" SET status = 'pausada' WHERE codigo = 'executivo_transferido'`);
  assert.equal((await contexto()).contexto.personaDoLead, null, 'persona que saiu do ar deixa de valer');
});

test('qualificações com o que falta, sem o enquadramento (A21), e visitas no fuso do produto', async () => {
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, mirante]);
  await db
    .cliente(CTX_AGENTE)
    .$transaction((t) =>
      gravarDadosLead(t, { leadId, produtoId: mirante, dados: { finalidade: 'investir' } }, relogio),
    );
  await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, '2026-12-03T15:00:00Z', now())`,
    [leadId, mirante, conversaId],
  );
  const c = await contexto();
  const [q] = c.contexto.qualificacoes;
  assert.equal(q!.produto, 'Mirante do Rio');
  assert.equal(q!.status, 'em_andamento');
  assert.deepEqual(q!.camposFaltando, ['formaPagamento', 'prazo']);
  assert.ok(
    !('categoriasElegiveis' in q!) && !('enquadramentoAConfirmar' in q!),
    'o enquadramento é da ficha do especialista',
  );
  assert.doesNotMatch(JSON.stringify(c.contexto), /LIVRE/, 'nenhum código de categoria');
  assert.deepEqual(c.contexto.lead.dados, { finalidade: 'investir' });
  assert.deepEqual(c.contexto.visitas, [
    {
      id: c.contexto.visitas[0]!.id,
      produto: 'Mirante do Rio',
      dataHora: '2026-12-03T11:00:00-04:00',
      status: 'agendada',
    },
  ]);
  assert.equal(c.perfil.visitaEmFoco?.produtoId, mirante);
});

test('qualificações com os últimos sinais, se o lead está marcado e por que a marcação saiu', async () => {
  const t = <T>(fn: Parameters<ReturnType<typeof db.cliente>['$transaction']>[0]) =>
    db.cliente(CTX_AGENTE).$transaction(fn) as Promise<T>;
  const gravar = (dados: Parameters<typeof gravarDadosLead>[1]['dados']) =>
    t((x) => gravarDadosLead(x, { leadId, produtoId: mirante, dados }, relogio));
  await gravar({ finalidade: 'morar', formaPagamento: 'a_vista', prazoMeses: 6 });
  await t((x) =>
    marcarInteresse(
      x,
      { leadId, produtoId: mirante, interesse: { tipo: 'real', sinais: ['prazo', 'recursos'] } },
      relogio,
    ),
  );
  let [q] = (await contexto()).contexto.qualificacoes;
  assert.equal(q!.marcado, true);
  assert.deepEqual(q!.sinaisInteresse, ['prazo', 'recursos']);
  assert.equal(q!.saidaMarcacao, null);

  // Prazo acima de 12 meses: a marcação sai, e os sinais ficam.
  await gravar({ prazoMeses: 24 });
  [q] = (await contexto()).contexto.qualificacoes;
  assert.equal(q!.marcado, false);
  assert.deepEqual(q!.sinaisInteresse, ['prazo', 'recursos']);
  assert.equal(q!.saidaMarcacao, 'compatibilidade');

  await t((x) => marcarInteresse(x, { leadId, produtoId: mirante, interesse: { tipo: 'curiosidade' } }, relogio));
  [q] = (await contexto()).contexto.qualificacoes;
  assert.equal(q!.marcado, false);
  assert.deepEqual(q!.sinaisInteresse, ['prazo', 'recursos']);
  assert.equal(q!.saidaMarcacao, 'curiosidade');
});

test('o contexto diz por que o turno roda: mensagem do lead, nudge ou envio de visita', async () => {
  const montar = (turn?: {
    trigger: 'mensagem_lead' | 'nudge' | 'confirmacao' | 'lembrete' | 'verificacao';
    visitaId: string | null;
  }) => montarContextoTurno(db.cliente(CTX_AGENTE), conversaId, AGORA, turn);
  assert.deepEqual((await montar()).contexto.motivoDoTurno, { tipo: 'mensagem_lead' });
  assert.deepEqual((await montar({ trigger: 'mensagem_lead', visitaId: null })).contexto.motivoDoTurno, {
    tipo: 'mensagem_lead',
  });
  assert.deepEqual((await montar({ trigger: 'nudge', visitaId: null })).contexto.motivoDoTurno, { tipo: 'nudge' });
  const visitaId = '0193a1b2-0000-7000-8000-000000000009';
  assert.deepEqual((await montar({ trigger: 'lembrete', visitaId })).contexto.motivoDoTurno, {
    tipo: 'lembrete',
    visitaId,
  });
});
