import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarCanal,
  eventoMensagem,
  receber,
  receberTexto,
  lerEventosTeste,
  jobsDa,
  conversaDoLead,
  turnsDa,
  mensagensDa,
  TELEFONE_LEAD,
} from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  registrarEventoEntrada,
  processarEvento,
  obterHistoricoConversa,
} from '../../../src/index.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const T0 = new Date('2026-12-01T12:00:00Z');
const seg = (s: number) => new Date(T0.getTime() + s * 1000);
let relogio: ReturnType<typeof relogioFixo>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
});
after(async () => {
  await pool.end();
  await db.fechar();
});

// ---------- Webhook: payload gravado e job criado na mesma transação ----------

test('registrarEventoEntrada grava o payload bruto e o job processarEvento', async () => {
  const payload = { qualquer: 'coisa', lista: [1, 2] };
  const { id } = await registrarEventoEntrada(db, payload, relogio);
  const { rows } = await pool.query(`SELECT payload, "dataRecebimento", "dataProcessamento" FROM "EventosEntrada"`);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].payload, payload);
  assert.equal(rows[0].dataRecebimento.getTime(), T0.getTime());
  assert.equal(rows[0].dataProcessamento, null);
  const jobs = await jobsDa(pool, 'processarEvento');
  assert.deepEqual(
    jobs.map((j) => j.payload),
    [{ eventoId: id }],
  );
});

test('processarEvento marca o evento como processado', async () => {
  const eventoId = await receberTexto(db, relogio, 'oi');
  const { rows } = await pool.query(`SELECT "dataProcessamento" FROM "EventosEntrada" WHERE id = $1`, [eventoId]);
  assert.equal(rows[0].dataProcessamento.getTime(), T0.getTime());
});

// ---------- Debounce ----------

test('3 mensagens em 4 s viram 1 Turn com runAt 5 s depois da última', async () => {
  await receberTexto(db, relogio, 'oi');
  relogio.avancar(2000);
  await receberTexto(db, relogio, 'vi o anúncio');
  relogio.avancar(2000);
  await receberTexto(db, relogio, 'tem 2 quartos?');

  const conversa = await conversaDoLead(pool);
  const turns = await turnsDa(pool, conversa.id);
  assert.equal(turns.length, 1);
  assert.equal(turns[0].status, 'pendente');
  assert.equal(turns[0].trigger, 'mensagem_lead');
  assert.equal(turns[0].runAt.getTime(), seg(9).getTime());
  assert.equal(turns[0].primeiraMensagemEm.getTime(), T0.getTime());

  const entrada = await mensagensDa(pool, conversa.id, 'entrada');
  assert.equal(entrada.length, 3);
  for (const m of entrada) {
    assert.equal(m.turnId, turns[0].id, 'as mensagens ficam ligadas ao Turn que vai respondê-las');
    assert.equal(m.origem, 'lead');
  }

  const jobs = await jobsDa(pool, 'rodarTurno');
  assert.equal(jobs.length, 1, 'job_key em modo replace: um job pendente por conversa');
  assert.deepEqual(jobs[0]!.payload, { conversaId: conversa.id });
  assert.equal(jobs[0]!.key, `rodarTurno:${conversa.id}`);
  assert.equal(jobs[0]!.run_at.getTime(), seg(9).getTime());
});

test('o debounce respeita o teto de 20 s depois da primeira mensagem', async () => {
  let anterior = 0;
  for (const s of [0, 4, 8, 12, 16, 19]) {
    relogio.avancar((s - anterior) * 1000);
    anterior = s;
    await receberTexto(db, relogio, `mensagem ${s}`);
  }
  const conversa = await conversaDoLead(pool);
  const [turn] = await turnsDa(pool, conversa.id);
  assert.equal(turn.runAt.getTime(), seg(20).getTime());
  const [job] = await jobsDa(pool, 'rodarTurno');
  assert.equal(job!.run_at.getTime(), seg(20).getTime());
});

test('mensagem com um Turn rodando cria um novo Turn pendente', async () => {
  await receberTexto(db, relogio, 'oi');
  const conversa = await conversaDoLead(pool);
  await pool.query(`UPDATE "Turns" SET status = 'rodando', "startedAt" = $1 WHERE "conversaId" = $2`, [
    seg(5),
    conversa.id,
  ]);
  relogio.avancar(6000);
  await receberTexto(db, relogio, 'esqueci de perguntar');
  const turns = await turnsDa(pool, conversa.id);
  assert.deepEqual(turns.map((t) => t.status).sort(), ['pendente', 'rodando']);
  const pendente = turns.find((t) => t.status === 'pendente');
  assert.equal(pendente.runAt.getTime(), seg(11).getTime());
});

// ---------- Dedupe, ordem e limpeza ----------

test('evento repetido não duplica a mensagem', async () => {
  const evento = eventoMensagem({ texto: 'oi', data: T0, waMessageId: 'wamid.repetido' });
  const eventoId = await receber(db, relogio, evento);
  await receber(db, relogio, evento); // a Meta reenvia
  await processarEvento(db, eventoId, { relogio, lerEventos: lerEventosTeste }); // o job roda de novo
  const conversa = await conversaDoLead(pool);
  assert.equal((await mensagensDa(pool, conversa.id, 'entrada')).length, 1);
  assert.equal((await turnsDa(pool, conversa.id)).length, 1);
});

test('jobs fora de ordem respeitam o timestamp do WhatsApp', async () => {
  relogio.avancar(11_000);
  await receber(db, relogio, eventoMensagem({ texto: 'segunda', data: seg(10) }));
  relogio.avancar(1000);
  await receber(db, relogio, eventoMensagem({ texto: 'primeira', data: seg(0) }));

  const conversa = await conversaDoLead(pool);
  assert.equal(conversa.dataUltimaEntrada.getTime(), seg(10).getTime(), 'dataUltimaEntrada não volta');
  const historico = await obterHistoricoConversa(db, conversa.id);
  assert.deepEqual(
    historico.map((m) => m.texto),
    ['primeira', 'segunda'],
  );
});

test('a ENTRADA limpa CPF do texto antes de gravar', async () => {
  await receberTexto(db, relogio, 'meu cpf é 529.982.247-25, pode anotar');
  const conversa = await conversaDoLead(pool);
  const [m] = await mensagensDa(pool, conversa.id, 'entrada');
  assert.ok(!m.texto.includes('529.982.247-25'));
  assert.match(m.texto, /pode anotar$/);
});

// ---------- Identidade do lead (A10) ----------

test('primeira mensagem cria lead, conversa ativa e grava o nome do perfil (A6)', async () => {
  await receberTexto(db, relogio, 'oi', { nome: 'Marina Souza' });
  const { rows: leads } = await pool.query(`SELECT * FROM "Leads"`);
  assert.equal(leads.length, 1);
  assert.equal(leads[0].telefone, TELEFONE_LEAD);
  assert.equal(leads[0].nomePerfil, 'Marina Souza');
  const conversa = await conversaDoLead(pool);
  assert.equal(conversa.status, 'ativa');
  assert.equal(conversa.dataUltimaEntrada.getTime(), T0.getTime());
});

test('lead que chega por BSUID e depois por telefone tem o telefone completado', async () => {
  await receberTexto(db, relogio, 'oi', { telefone: null, bsuid: 'BR.bsuid.1' });
  relogio.avancar(1000);
  await receberTexto(db, relogio, 'tudo bem?', { telefone: TELEFONE_LEAD, bsuid: 'BR.bsuid.1' });
  const { rows } = await pool.query(`SELECT telefone, bsuid FROM "Leads"`);
  assert.deepEqual(rows, [{ telefone: TELEFONE_LEAD, bsuid: 'BR.bsuid.1' }]);
  assert.equal((await pool.query(`SELECT 1 FROM "Conversas"`)).rowCount, 1);
});

test('lead que chega por telefone e depois por BSUID tem o BSUID completado', async () => {
  await receberTexto(db, relogio, 'oi');
  relogio.avancar(1000);
  await receberTexto(db, relogio, 'oi de novo', { bsuid: 'BR.bsuid.2' });
  const { rows } = await pool.query(`SELECT telefone, bsuid FROM "Leads"`);
  assert.deepEqual(rows, [{ telefone: TELEFONE_LEAD, bsuid: 'BR.bsuid.2' }]);
});

test('conflito entre dois leads grava alerta e não funde', async () => {
  await receberTexto(db, relogio, 'sou o lead do bsuid', { telefone: null, bsuid: 'BR.bsuid.3' });
  await receberTexto(db, relogio, 'sou o lead do telefone', { telefone: '5511977776666' });
  relogio.avancar(1000);
  await receberTexto(db, relogio, 'e agora?', { telefone: '5511977776666', bsuid: 'BR.bsuid.3' });

  const { rows: leads } = await pool.query(`SELECT id, telefone, bsuid FROM "Leads" ORDER BY "createdAt", id`);
  assert.equal(leads.length, 2, 'nunca funde dois leads automaticamente');
  assert.deepEqual(
    leads.map((l) => [l.telefone, l.bsuid]),
    [
      [null, 'BR.bsuid.3'],
      ['5511977776666', null],
    ],
  );
  const { rows: alertas } = await pool.query(`SELECT * FROM "Eventos" WHERE tipo = 'conflito_identidade'`);
  assert.equal(alertas.length, 1);
  assert.equal(alertas[0].ator, 'sistema');
  assert.deepEqual(new Set(alertas[0].dados.leadIds), new Set(leads.map((l) => l.id)));
  const { rows: destino } = await pool.query(
    `SELECT c."leadId" FROM "Mensagens" m JOIN "Conversas" c ON c.id = m."conversaId" WHERE m.texto = 'e agora?'`,
  );
  assert.equal(destino[0].leadId, leads[0].id, 'o BSUID tem precedência na busca');
});
