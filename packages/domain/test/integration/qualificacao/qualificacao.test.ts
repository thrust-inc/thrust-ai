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
  gravarDadosLead,
  marcarInteresse,
  type DadosLeadInformados,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const carregar = (arquivo: string) => lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto(arquivo), 'utf8')));

let aurora: string; // objetivo, forma de pagamento, faixa de renda e região (Zona Sul); HIS-1 até 3 SM e MERC
let mirante: string; // objetivo, forma de pagamento e prazo até 12 meses; faixa só se financiado
let leadId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  aurora = (await importarProduto(db, carregar('ficticio-jardim-aurora.json'), relogio)).produtoId;
  mirante = (await importarProduto(db, carregar('ficticio-mirante-do-rio.json'), relogio)).produtoId;
  leadId = (
    await pool.query(
      `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511999990000', now()) RETURNING id`,
    )
  ).rows[0].id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const tx = <T>(fn: Parameters<ReturnType<typeof db.cliente>['$transaction']>[0]) =>
  db.cliente(CTX_AGENTE).$transaction(fn) as Promise<T>;
const gravar = (dados: DadosLeadInformados, produtoId?: string) =>
  tx<Awaited<ReturnType<typeof gravarDadosLead>>>((t) => gravarDadosLead(t, { leadId, produtoId, dados }, relogio));
const marcar = (produtoId: string, interesse: Parameters<typeof marcarInteresse>[1]['interesse']) =>
  tx<Awaited<ReturnType<typeof marcarInteresse>>>((t) => marcarInteresse(t, { leadId, produtoId, interesse }, relogio));
/** Visita do lead no produto, numa conversa nova. */
async function criarVisita(produtoId: string, dataHora: string, status = 'agendada') {
  const wa = await pool.query(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'w', 'p', now()) RETURNING id`,
  );
  const conversa = await pool.query(
    `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
    [leadId, wa.rows[0].id],
  );
  const v = await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", status, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now()) RETURNING id`,
    [leadId, produtoId, conversa.rows[0].id, dataHora, status],
  );
  return v.rows[0].id as string;
}
async function qualificacao(produtoId: string) {
  const { rows } = await pool.query(
    `SELECT *, "sinaisInteresse"::text[] AS "sinaisInteresse" FROM "Qualificacoes" WHERE "leadId" = $1 AND "produtoId" = $2`,
    [leadId, produtoId],
  );
  return rows[0];
}

const COMPATIVEL_COM_OS_DOIS: DadosLeadInformados = {
  finalidade: 'morar',
  formaPagamento: 'financiado',
  rendaMinSm: 3,
  rendaMaxSm: 8,
  regioes: ['Zona Sul', 'Zona Oeste'],
  prazoMeses: 6,
};

test('gravar dados cria a qualificação do produto em andamento, com os campos que faltam', async () => {
  const r = await gravar({ finalidade: 'morar' }, aurora);
  assert.equal(r.qualificacoes[aurora]!.status, 'em_andamento');
  assert.deepEqual(r.qualificacoes[aurora]!.compatibilidade.camposFaltando, ['formaPagamento', 'faixaRenda', 'regiao']);
  const { rows } = await pool.query(`SELECT finalidade FROM "DadosLead" WHERE "leadId" = $1`, [leadId]);
  assert.equal(rows[0].finalidade, 'morar');
  assert.equal((await qualificacao(aurora)).status, 'em_andamento');
});

test('os dados se acumulam: gravar um campo não apaga os outros', async () => {
  await gravar({ finalidade: 'morar', regioes: ['Zona Sul'] }, aurora);
  await gravar({ formaPagamento: 'a_vista' });
  const { rows } = await pool.query(
    `SELECT finalidade, regioes, "formaPagamento" FROM "DadosLead" WHERE "leadId" = $1`,
    [leadId],
  );
  assert.deepEqual(rows[0], { finalidade: 'morar', regioes: ['Zona Sul'], formaPagamento: 'a_vista' });
});

test('enquadramento gravado na qualificação; faixa recusada fica a confirmar', async () => {
  await gravar({ ...COMPATIVEL_COM_OS_DOIS, rendaMinSm: 0, rendaMaxSm: 3 }, aurora);
  let q = await qualificacao(aurora);
  assert.deepEqual(q.categoriasElegiveis, ['HIS-1', 'MERC']);
  assert.equal(q.enquadramentoAConfirmar, false);
  await gravar({ rendaMinSm: null, rendaMaxSm: null, rendaRecusada: true });
  q = await qualificacao(aurora);
  assert.equal(q.enquadramentoAConfirmar, true);
  assert.equal(q.status, 'em_andamento', '"prefiro não informar" não reprova');
});

test('a marcação de interesse exige compatibilidade', async () => {
  await gravar({ finalidade: 'morar' }, aurora);
  const r = await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  assert.equal(r.ok ? null : r.motivo, 'sem_compatibilidade');
  assert.equal((await qualificacao(aurora)).status, 'em_andamento');
});

test('a marcação segue a regra do núcleo: 2 sinais, um de prazo, recursos ou motivação', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  for (const sinais of [[], ['prazo'], ['decisao', 'perguntas_comprador'], ['visita', 'visita']] as const) {
    const r = await marcar(aurora, { tipo: 'real', sinais: [...sinais] });
    assert.equal(r.ok ? null : r.motivo, 'sinais_insuficientes', sinais.join(','));
  }
  assert.equal((await qualificacao(aurora)).status, 'em_andamento');

  const r = await marcar(aurora, { tipo: 'real', sinais: ['motivacao', 'decisao'] });
  assert.ok(r.ok);
  const q = await qualificacao(aurora);
  assert.equal(q.status, 'qualificado');
  assert.deepEqual(q.sinaisInteresse, ['motivacao', 'decisao']);
  assert.ok(q.dataMarcacaoInteresse);
  const { rows } = await pool.query(`SELECT tipo, dados FROM "Eventos" WHERE "entidadeId" = $1 ORDER BY "createdAt"`, [
    q.id,
  ]);
  assert.ok(rows.some((e) => e.tipo === 'qualificacao_status' && e.dados.para === 'qualificado'));
});

test('sem renda declarada, recursos ou prazo precisam estar entre os sinais', async () => {
  await gravar({ ...COMPATIVEL_COM_OS_DOIS, formaPagamento: 'a_vista', rendaMinSm: null, rendaMaxSm: null }, mirante);
  const r = await marcar(mirante, { tipo: 'real', sinais: ['motivacao', 'decisao'] });
  assert.equal(r.ok ? null : r.motivo, 'sinais_insuficientes');
  assert.ok((await marcar(mirante, { tipo: 'real', sinais: ['motivacao', 'recursos'] })).ok);
  assert.equal((await qualificacao(mirante)).status, 'qualificado');
});

test('sinal de curiosidade volta a qualificação para em_andamento e mantém os sinais', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  const r = await marcar(aurora, { tipo: 'curiosidade' });
  assert.ok(r.ok);
  let q = await qualificacao(aurora);
  assert.equal(q.status, 'em_andamento');
  assert.deepEqual(q.sinaisInteresse, ['prazo', 'recursos'], 'o que o lead disse continua valendo');
  assert.equal(q.dataMarcacaoInteresse, null);
  assert.equal(q.saidaMarcacao, 'curiosidade');

  // Uma nova marcação aceita os sinais antigos e limpa o motivo da saída.
  assert.ok((await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] })).ok);
  q = await qualificacao(aurora);
  assert.equal(q.status, 'qualificado');
  assert.equal(q.saidaMarcacao, null);
});

test('curiosidade depois da marcação removida mantém os sinais e passa a ser o motivo da saída', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  await gravar({ regioes: ['Zona Norte'] });
  assert.equal((await qualificacao(aurora)).saidaMarcacao, 'compatibilidade');
  assert.ok((await marcar(aurora, { tipo: 'curiosidade' })).ok);
  const q = await qualificacao(aurora);
  assert.deepEqual(q.sinaisInteresse, ['prazo', 'recursos']);
  assert.equal(q.saidaMarcacao, 'curiosidade');
});

test('curiosidade sem marcação anterior grava o motivo, sem sinais', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  assert.ok((await marcar(aurora, { tipo: 'curiosidade' })).ok);
  const q = await qualificacao(aurora);
  assert.equal(q.status, 'em_andamento');
  assert.deepEqual(q.sinaisInteresse ?? [], []);
  assert.equal(q.saidaMarcacao, 'curiosidade');
});

test('dado novo que quebra a compatibilidade derruba a qualificação e apaga a marcação, mas mantém os sinais', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  await gravar({ regioes: ['Zona Norte'] });
  let q = await qualificacao(aurora);
  assert.equal(q.status, 'desqualificado');
  assert.equal(q.motivoDesqualificacao, 'regiao');
  assert.equal(q.dataMarcacaoInteresse, null);
  assert.deepEqual(q.sinaisInteresse, ['prazo', 'recursos']);
  assert.equal(q.saidaMarcacao, 'compatibilidade');

  // Corrigido o dado, a compatibilidade volta, mas o interesse precisa ser marcado de novo.
  await gravar({ regioes: ['Zona Sul'] });
  q = await qualificacao(aurora);
  assert.equal(q.status, 'em_andamento');
  assert.equal(q.motivoDesqualificacao, null);
  assert.deepEqual(q.sinaisInteresse, ['prazo', 'recursos']);
  assert.equal(q.saidaMarcacao, 'compatibilidade');

  // O modelo marca de novo com os sinais guardados.
  assert.ok((await marcar(aurora, { tipo: 'real', sinais: q.sinaisInteresse })).ok);
  q = await qualificacao(aurora);
  assert.equal(q.status, 'qualificado');
  assert.equal(q.saidaMarcacao, null);
});

test('dado que quebra a compatibilidade sem marcação não muda o motivo da saída', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await marcar(aurora, { tipo: 'curiosidade' });
  await gravar({ regioes: ['Zona Norte'] });
  assert.equal((await qualificacao(aurora)).saidaMarcacao, 'curiosidade');
});

test('o recálculo informa a marcação removida, inclusive nos outros produtos do lead', async () => {
  await gravar({ ...COMPATIVEL_COM_OS_DOIS, prazoMeses: 6 }, aurora);
  await gravar({}, mirante);
  await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  await marcar(mirante, { tipo: 'real', sinais: ['prazo', 'recursos'] });

  // Prazo de 24 meses: o Mirante aceita no máximo 12, o Aurora não exige prazo.
  const { qualificacoes } = await gravar({ prazoMeses: 24 }, aurora);
  assert.equal(qualificacoes[aurora]!.marcacaoRemovida, false);
  assert.equal(qualificacoes[mirante]!.marcacaoRemovida, true);
  assert.equal(qualificacoes[mirante]!.status, 'desqualificado');

  // Sem marcação para apagar, nada é informado.
  const de_novo = await gravar({ prazoMeses: 24 }, aurora);
  assert.equal(de_novo.qualificacoes[mirante]!.marcacaoRemovida, false);
});

test('dado que passa a faltar também remove a marcação, e o status volta para em_andamento', async () => {
  // À vista, o Mirante não pede a faixa de renda; financiado, passa a pedir.
  await gravar({ finalidade: 'morar', formaPagamento: 'a_vista', prazoMeses: 6 }, mirante);
  assert.ok((await marcar(mirante, { tipo: 'real', sinais: ['prazo', 'recursos'] })).ok);
  const { qualificacoes } = await gravar({ formaPagamento: 'financiado' });
  assert.equal(qualificacoes[mirante]!.marcacaoRemovida, true);
  assert.equal(qualificacoes[mirante]!.status, 'em_andamento');
  assert.ok(qualificacoes[mirante]!.compatibilidade.camposFaltando.length);
});

test('lead que perde a qualificação com visita futura: a visita continua e a equipe recebe um alerta', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  const visita = await criarVisita(aurora, '2026-12-05T13:00:00Z');

  await gravar({ regioes: ['Zona Norte'] });
  const v = (await pool.query(`SELECT status FROM "Visitas" WHERE id = $1`, [visita])).rows[0];
  assert.equal(v.status, 'agendada');
  const { rows } = await pool.query(`SELECT tipo, ator, dados FROM "Eventos" WHERE "entidadeId" = $1`, [visita]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].tipo, 'alerta_visita_sem_qualificacao');
  assert.equal(rows[0].ator, 'sistema');
  assert.equal(rows[0].dados.status, 'desqualificado');
  assert.equal(rows[0].dados.requisitoNaoAtendido, 'regiao');

  // O mesmo dado de novo não repete o alerta: o lead já não estava qualificado.
  await gravar({ regioes: ['Zona Norte'] });
  const n = await pool.query(`SELECT 1 FROM "Eventos" WHERE "entidadeId" = $1`, [visita]);
  assert.equal(n.rowCount, 1);
});

test('lead que perde a qualificação sem visita futura não gera alerta', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  await criarVisita(aurora, '2026-11-20T13:00:00Z', 'realizada');
  await gravar({ regioes: ['Zona Norte'] });
  const n = await pool.query(`SELECT 1 FROM "Eventos" WHERE tipo = 'alerta_visita_sem_qualificacao'`);
  assert.equal(n.rowCount, 0);
});

test('o recálculo alcança todos os produtos do lead e nunca marca interesse nos outros', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await gravar({}, mirante);
  await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  assert.equal((await qualificacao(mirante)).status, 'em_andamento', 'compatível, mas sem marcação');

  // Prazo de 24 meses: o Mirante aceita no máximo 12; o Aurora não exige prazo.
  await gravar({ prazoMeses: 24 });
  assert.equal((await qualificacao(mirante)).status, 'desqualificado');
  assert.equal((await qualificacao(mirante)).motivoDesqualificacao, 'prazo');
  assert.equal((await qualificacao(aurora)).status, 'qualificado');
});

test('a qualificação manual não é recalculada', async () => {
  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await pool.query(
    `UPDATE "Qualificacoes" SET status = 'qualificado', origem = 'manual', "motivoManual" = 'exceção' WHERE "produtoId" = $1`,
    [aurora],
  );
  await gravar({ regioes: ['Zona Norte'] });
  const q = await qualificacao(aurora);
  assert.equal(q.status, 'qualificado');
  assert.equal(q.origem, 'manual');
});

test('a primeira qualificação da atribuição gera o QualifiedLead e o acesso do tenant; a segunda, só o acesso', async () => {
  const um = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];
  const wa = await um(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'w', 'p', now()) RETURNING id`,
  );
  const conversa = await um(
    `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
    [leadId, wa.id],
  );
  const atribuicao = await um(
    `INSERT INTO "AtribuicoesAnuncio" (id, "conversaId", "anuncioId", "sourceId", "ctwaClid", "dataReferral", "updatedAt")
     SELECT gen_random_uuid(), $1, id, "sourceId", 'clid', now(), now() FROM "AnunciosMeta" WHERE "sourceId" = 'ficticio-aurora-01' RETURNING id`,
    [conversa.id],
  );
  await pool.query(`UPDATE "Conversas" SET "atribuicaoAtivaId" = $2 WHERE id = $1`, [conversa.id, atribuicao.id]);

  await gravar(COMPATIVEL_COM_OS_DOIS, aurora);
  await gravar({}, mirante);
  const marcarNa = (produtoId: string) =>
    tx((t) =>
      marcarInteresse(
        t,
        { leadId, produtoId, conversaId: conversa.id, interesse: { tipo: 'real', sinais: ['prazo', 'recursos'] } },
        relogio,
      ),
    );
  await marcarNa(aurora);
  await marcarNa(mirante);

  const { rows: eventos } = await pool.query(
    `SELECT "eventName", status FROM "EventosMeta" WHERE destino = 'mensagens' ORDER BY id`,
  );
  // Quem qualificou conversou de fato: o LeadSubmitted sai junto, e antes (A47).
  assert.deepEqual(eventos, [
    { eventName: 'LeadSubmitted', status: 'pendente' },
    { eventName: 'QualifiedLead', status: 'pendente' },
  ]);
  const marcada = await um(`SELECT "conversaReal", "dataConversaReal" FROM "Conversas" WHERE id = $1`, [conversa.id]);
  assert.deepEqual(marcada, { conversaReal: true, dataConversaReal: relogio.agora() });
  const { rows: acessos } = await pool.query(`SELECT "produtoId", motivo FROM "AcessosLead" ORDER BY "createdAt"`);
  assert.deepEqual(
    acessos.map((a) => [a.produtoId, a.motivo]),
    [
      [aurora, 'qualificado'],
      [mirante, 'qualificado'],
    ],
  );
});

test('no produto que exige não ter imóvel, quem tem é desqualificado; nos outros, nada muda', async () => {
  await pool.query(
    `UPDATE "Produtos" SET "criteriosQualificacao" = "criteriosQualificacao" || '{"semImovelProprio": true, "impeditivos": ["regiao", "imovelProprio"]}' WHERE id = $1`,
    [aurora],
  );
  await gravar({ ...COMPATIVEL_COM_OS_DOIS, rendaMinSm: 0, rendaMaxSm: 3 }, aurora);
  await gravar({}, mirante);
  const r = await gravar({ possuiImovel: true });
  assert.equal(r.qualificacoes[aurora]!.status, 'desqualificado');
  assert.equal(r.qualificacoes[aurora]!.compatibilidade.requisitoNaoAtendido, 'imovelProprio');
  assert.equal((await qualificacao(aurora)).motivoDesqualificacao, 'imovelProprio');
  assert.notEqual(r.qualificacoes[mirante]!.compatibilidade.requisitoNaoAtendido, 'imovelProprio');
});

test('requisito contornável deixa a qualificação em andamento, sem marcação, até o lead dizer que não tem contorno', async () => {
  // O Jardim Aurora declara a região como impeditivo; aqui ela passa a ser contornável, o padrão.
  await pool.query(
    `UPDATE "Produtos" SET "criteriosQualificacao" = "criteriosQualificacao" - 'impeditivos' WHERE id = $1`,
    [aurora],
  );
  await gravar({ ...COMPATIVEL_COM_OS_DOIS, regioes: ['Zona Norte'] }, aurora);
  let q = await qualificacao(aurora);
  assert.equal(q.status, 'em_andamento');
  assert.equal(q.motivoDesqualificacao, null);
  const marcacao = await marcar(aurora, { tipo: 'real', sinais: ['prazo', 'recursos'] });
  assert.equal(marcacao.ok ? null : marcacao.motivo, 'sem_compatibilidade');

  const r = await tx<Awaited<ReturnType<typeof gravarDadosLead>>>((t) =>
    gravarDadosLead(t, { leadId, produtoId: aurora, dados: {}, semContorno: ['regiao'] }, relogio),
  );
  assert.equal(r.qualificacoes[aurora]!.status, 'desqualificado');
  q = await qualificacao(aurora);
  assert.equal(q.motivoDesqualificacao, 'regiao');
  assert.deepEqual(q.requisitosSemContorno, ['regiao']);

  // Uma região atendida resolve o requisito, e o "sem contorno" que não vale mais é apagado.
  await gravar({ regioes: ['Zona Sul'] });
  q = await qualificacao(aurora);
  assert.equal(q.status, 'em_andamento');
  assert.deepEqual(q.requisitosSemContorno, []);
});
