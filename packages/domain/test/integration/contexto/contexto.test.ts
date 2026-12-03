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
  montarContextoTurno,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Terça-feira, 01/12/2026, 2h10 UTC: ainda segunda-feira em São Paulo e em Manaus.
const AGORA = new Date('2026-12-01T02:10:00Z');
const relogio = relogioFixo(AGORA);
const arquivo = (nome: string) =>
  lerArquivoProduto(JSON.parse(readFileSync(new URL(`../../../catalogo/${nome}`, import.meta.url), 'utf8')));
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
  assert.equal(c.contexto.persona, null);
  assert.equal(c.perfil.perfil, 'qualificar_agendar');
  assert.equal(c.contexto.lead.nome, 'Ana');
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
  assert.equal(c.contexto.persona?.codigo, 'padrao');
  assert.equal(c.produtoAtivoId, mirante);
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
