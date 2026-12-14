// A migration que preenche as datas da conversa real e da primeira passagem (A48), rodada sobre
// conversas que já existiam: as colunas voltam a vazio, e o SQL dela é aplicado de novo.
import { readFile } from 'node:fs/promises';
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal } from '../conversa.ts';
import { inserirLeadComConversa, inserirQualificacao, inserirVisita } from '../painel/apoio.ts';

const pool = novoPool();
const SQL = new URL(
  '../../../prisma/migrations/20261214010000_preencher_conversa_real/migration.sql',
  import.meta.url,
);
const dia = (n: number) => new Date(Date.UTC(2026, 11, n, 12));
let canal: Awaited<ReturnType<typeof criarCanal>>;
let telefone = 5511900000000;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
});
after(() => pool.end());

/** Conversa antiga: criada no dia 1 e alterada no dia 9. */
async function antiga(campos: { status?: string; conversaReal?: boolean } = {}) {
  const c = await inserirLeadComConversa(pool, canal.waAccountId, String(telefone++));
  await pool.query(
    `UPDATE "Conversas" SET status = $2, "conversaReal" = $3, "createdAt" = $4, "updatedAt" = $5 WHERE id = $1`,
    [c.conversaId, campos.status ?? 'ativa', campos.conversaReal ?? false, dia(1), dia(9)],
  );
  return c;
}

async function migrar(conversaId: string) {
  await pool.query(await readFile(SQL, 'utf8'));
  const { rows } = await pool.query(
    `SELECT "conversaReal", "dataConversaReal", "dataPrimeiraPassagem", "updatedAt" FROM "Conversas" WHERE id = $1`,
    [conversaId],
  );
  return rows[0];
}

const dados = (leadId: string, createdAt: Date) =>
  pool.query(
    `INSERT INTO "DadosLead" (id, "leadId", "createdAt", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now())`,
    [leadId, createdAt],
  );

test('a data da conversa real é a mais antiga entre os dados, a qualificação e a visita', async () => {
  const c = await antiga();
  await dados(c.leadId, dia(4));
  const q = await inserirQualificacao(pool, { leadId: c.leadId, produtoId: canal.produtoId });
  await pool.query(`UPDATE "Qualificacoes" SET "createdAt" = $2 WHERE id = $1`, [q, dia(3)]);
  const v = await inserirVisita(pool, { ...c, produtoId: canal.produtoId, dataHora: dia(20), status: 'cancelada' });
  await pool.query(`UPDATE "Visitas" SET "createdAt" = $2 WHERE id = $1`, [v, dia(5)]);
  const r = await migrar(c.conversaId);
  assert.deepEqual(r.dataConversaReal, dia(3));
  assert.equal(r.conversaReal, false, 'a marca não muda, para não liberar nudge');
  assert.deepEqual(r.updatedAt, dia(9));
});

test('cada origem da data vale sozinha', async () => {
  const soDados = await antiga();
  await dados(soDados.leadId, dia(4));
  assert.deepEqual((await migrar(soDados.conversaId)).dataConversaReal, dia(4));
  const soVisita = await antiga();
  const v = await inserirVisita(pool, { ...soVisita, produtoId: canal.produtoId, dataHora: dia(20) });
  await pool.query(`UPDATE "Visitas" SET "createdAt" = $2 WHERE id = $1`, [v, dia(5)]);
  assert.deepEqual((await migrar(soVisita.conversaId)).dataConversaReal, dia(5));
});

test('marcada como real e sem outra data, vale a última alteração; sem nada, fica vazia', async () => {
  const real = await antiga({ conversaReal: true });
  const r = await migrar(real.conversaId);
  assert.deepEqual([r.conversaReal, r.dataConversaReal], [true, dia(9)]);
  const vazia = await migrar((await antiga()).conversaId);
  assert.deepEqual([vazia.dataConversaReal, vazia.dataPrimeiraPassagem], [null, null]);
});

test('a primeira passagem vem do primeiro evento, ou da última alteração de quem está com a equipe', async () => {
  const c = await antiga();
  for (const [tipo, quando] of [
    ['conversa_devolvida', dia(2)],
    ['handoff', dia(4)],
    ['conversa_assumida', dia(3)],
  ] as const) {
    await pool.query(
      `INSERT INTO "Eventos" (id, tipo, entidade, "entidadeId", ator, "createdAt") VALUES (gen_random_uuid(), $1, 'Conversas', $2, 'sistema', $3)`,
      [tipo, c.conversaId, quando],
    );
  }
  assert.deepEqual((await migrar(c.conversaId)).dataPrimeiraPassagem, dia(3));
  const comEquipe = await antiga({ status: 'com_humano' });
  assert.deepEqual((await migrar(comEquipe.conversaId)).dataPrimeiraPassagem, dia(9));
});

test('a migration não cria evento da Meta', async () => {
  await migrar((await antiga({ conversaReal: true })).conversaId);
  assert.equal((await pool.query(`SELECT 1 FROM "EventosMeta"`)).rowCount, 0);
});
