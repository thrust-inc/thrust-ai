import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase } from '../fixtures.ts';
import { criarDb, CTX_AGENTE, calcularPerfil } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const AGORA = new Date('2026-12-01T12:00:00Z');
const HORA = 3600_000;
let base: Awaited<ReturnType<typeof criarBase>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function visita(deslocamentoMs: number, status = 'agendada', produtoId = base.produtoId) {
  const { rows } = await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", status, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now()) RETURNING id`,
    [base.leadId, produtoId, base.conversaId, new Date(AGORA.getTime() + deslocamentoMs), status],
  );
  return rows[0].id as string;
}
async function outroProduto() {
  const { rows } = await pool.query(
    `INSERT INTO "Produtos" (id, "tenantId", nome, "financiamentosAceitos", "regioesAtendidas", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'Outro', '{}', '{}', now()) RETURNING id`,
    [base.tenantId],
  );
  return rows[0].id as string;
}
const perfil = () => calcularPerfil(db.cliente(CTX_AGENTE), base.conversaId, AGORA);

const BASE_QUALIFICAR = [
  'agendarVisita',
  'buscarProdutos',
  'consultarProduto',
  'definirPerfilComprador',
  'encerrarConversa',
  'enviarMidia',
  'marcarQualificado',
  'obterJanelaVisitas',
  'registrarQualificacao',
  'responder',
  'transferirParaHumano',
];

test('sem visita: qualificar e agendar, sem alterarVisita nem registrarResultadoVisita', async () => {
  const p = await perfil();
  assert.equal(p.perfil, 'qualificar_agendar');
  assert.deepEqual([...p.tools].sort(), BASE_QUALIFICAR);
  assert.equal(p.visitaEmFoco, null);
});

test('com visita futura: alterarVisita entra', async () => {
  const id = await visita(24 * HORA);
  const p = await perfil();
  assert.equal(p.perfil, 'qualificar_agendar');
  assert.deepEqual([...p.tools].sort(), [...BASE_QUALIFICAR, 'alterarVisita'].sort());
  assert.equal(p.visitaEmFoco?.id, id);
});

test('visita passada sem resultado: pós-visita, pela mais antiga', async () => {
  const antiga = await visita(-48 * HORA, 'agendada', await outroProduto());
  await visita(-2 * HORA);
  const p = await perfil();
  assert.equal(p.perfil, 'pos_visita');
  assert.equal(p.visitaEmFoco?.id, antiga);
  assert.deepEqual([...p.tools].sort(), [
    'agendarVisita',
    'buscarProdutos',
    'consultarProduto',
    'encerrarConversa',
    'obterJanelaVisitas',
    'registrarResultadoVisita',
    'responder',
    'transferirParaHumano',
  ]);
});

test('visita passada já consolidada: volta a qualificar e agendar, com registrarResultadoVisita', async () => {
  for (const status of ['realizada', 'nao_compareceu', 'sem_resultado']) {
    await limparTabelas(pool);
    base = await criarBase(pool);
    await visita(-2 * HORA, status);
    const p = await perfil();
    assert.equal(p.perfil, 'qualificar_agendar', status);
    assert.ok(p.tools.includes('registrarResultadoVisita'), status);
    assert.ok(!p.tools.includes('alterarVisita'), status);
  }
});

test('visita cancelada não conta como passada nem como futura', async () => {
  await visita(-2 * HORA, 'cancelada');
  await visita(24 * HORA, 'cancelada');
  const p = await perfil();
  assert.deepEqual([...p.tools].sort(), BASE_QUALIFICAR);
});

test('o pós-visita vale mesmo com outra visita futura marcada', async () => {
  await visita(24 * HORA, 'agendada', await outroProduto());
  const passada = await visita(-2 * HORA);
  const p = await perfil();
  assert.equal(p.perfil, 'pos_visita');
  assert.equal(p.visitaEmFoco?.id, passada);
});
