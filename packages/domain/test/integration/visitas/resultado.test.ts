import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import { criarDb, relogioFixo, CTX_AGENTE, registrarResultadoVisita } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const AGORA = new Date('2026-12-01T12:00:00Z');
const relogio = relogioFixo(AGORA);
let base: Awaited<ReturnType<typeof criarBase>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function visita(deslocamentoMs: number, status = 'agendada') {
  const { rows } = await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", status, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now()) RETURNING id`,
    [base.leadId, base.produtoId, base.conversaId, new Date(AGORA.getTime() + deslocamentoMs), status],
  );
  return rows[0].id as string;
}
const registrar = (args: Omit<Parameters<typeof registrarResultadoVisita>[1], 'leadId'>, leadId = base.leadId) =>
  db.cliente(CTX_AGENTE).$transaction((t) => registrarResultadoVisita(t, { leadId, ...args }, relogio));
const statusDa = async (id: string) =>
  (await pool.query(`SELECT status FROM "Visitas" WHERE id = $1`, [id])).rows[0].status;

test('o relato do lead grava em ResultadosVisita e consolida a visita', async () => {
  const id = await visita(-3600_000);
  const r = await registrar({
    visitaId: id,
    resultado: 'realizada',
    impressao: 'positiva',
    motivo: 'gostou da varanda',
  });
  assert.ok(r.ok);
  assert.equal(await statusDa(id), 'realizada');
  const { rows } = await pool.query(
    `SELECT origem, resultado, impressao, motivo, "dataRelato" FROM "ResultadosVisita"`,
  );
  assert.deepEqual(rows[0], {
    origem: 'lead',
    resultado: 'realizada',
    impressao: 'positiva',
    motivo: 'gostou da varanda',
    dataRelato: AGORA,
  });
});

test('nao_informado deixa a visita sem_resultado', async () => {
  const id = await visita(-3600_000);
  await registrar({ visitaId: id, resultado: 'nao_informado' });
  assert.equal(await statusDa(id), 'sem_resultado');
});

test('nao_informado não apaga o resultado que a equipe já informou', async () => {
  const id = await visita(-3600_000, 'realizada');
  await pool.query(
    `INSERT INTO "ResultadosVisita" (id, "visitaId", origem, resultado, "dataRelato", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'equipe', 'realizada', now(), now())`,
    [id],
  );
  await registrar({ visitaId: id, resultado: 'nao_informado' });
  assert.equal(await statusDa(id), 'realizada');
});

test('o relato do lead prevalece sobre o da equipe', async () => {
  const id = await visita(-3600_000, 'realizada');
  await pool.query(
    `INSERT INTO "ResultadosVisita" (id, "visitaId", origem, resultado, "dataRelato", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'equipe', 'realizada', now(), now())`,
    [id],
  );
  await registrar({ visitaId: id, resultado: 'nao_compareceu' });
  assert.equal(await statusDa(id), 'nao_compareceu');
});

test('visita futura recebe fora_do_horario; de outro lead ou cancelada, visita_nao_encontrada', async () => {
  const futura = await visita(3600_000);
  const r1 = await registrar({ visitaId: futura, resultado: 'realizada' });
  assert.equal(r1.ok ? null : r1.codigo, 'fora_do_horario');
  const passada = await visita(-3600_000, 'realizada');
  const r2 = await registrar({ visitaId: passada, resultado: 'realizada' }, crypto.randomUUID());
  assert.equal(r2.ok ? null : r2.codigo, 'visita_nao_encontrada');
  const cancelada = await visita(-7200_000, 'cancelada');
  const r3 = await registrar({ visitaId: cancelada, resultado: 'realizada' });
  assert.equal(r3.ok ? null : r3.codigo, 'visita_nao_encontrada');
});

test('resultado ou impressão fora da lista é parametro_invalido', async () => {
  const id = await visita(-3600_000);
  const r1 = await registrar({ visitaId: id, resultado: 'adorou' as never });
  assert.equal(r1.ok ? null : r1.codigo, 'parametro_invalido');
  const r2 = await registrar({ visitaId: id, resultado: 'realizada', impressao: 'amei' as never });
  assert.equal(r2.ok ? null : r2.codigo, 'parametro_invalido');
  assert.equal((await pool.query(`SELECT 1 FROM "ResultadosVisita"`)).rowCount, 0);
});
