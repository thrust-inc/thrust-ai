import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarBase, inserirTurn, inserirMensagemSaida } from '../fixtures.ts';

const pool = novoPool();
let base: Awaited<ReturnType<typeof criarBase>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  base = await criarBase(pool);
});
after(() => pool.end());

const violaUnico = { code: '23505' };

test('recusa 2 Turns pendentes na mesma conversa', async () => {
  await inserirTurn(pool, base.conversaId, 'pendente');
  await assert.rejects(inserirTurn(pool, base.conversaId, 'pendente'), violaUnico);
});

test('recusa 2 Turns rodando na mesma conversa', async () => {
  await inserirTurn(pool, base.conversaId, 'rodando');
  await assert.rejects(inserirTurn(pool, base.conversaId, 'rodando'), violaUnico);
});

test('aceita 1 Turn pendente e 1 rodando, e vários terminados', async () => {
  await inserirTurn(pool, base.conversaId, 'pendente');
  await inserirTurn(pool, base.conversaId, 'rodando');
  await inserirTurn(pool, base.conversaId, 'ok');
  await inserirTurn(pool, base.conversaId, 'ok');
});

test('recusa 2 mensagens enviando na mesma conversa', async () => {
  await inserirMensagemSaida(pool, base.conversaId, 'enviando');
  await assert.rejects(inserirMensagemSaida(pool, base.conversaId, 'enviando'), violaUnico);
  await inserirMensagemSaida(pool, base.conversaId, 'pendente');
  await inserirMensagemSaida(pool, base.conversaId, 'pendente');
});

test('recusa 2 visitas agendadas para o mesmo lead e produto (A5)', async () => {
  const visita = (status: string) =>
    pool.query(
      `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", status, "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, now(), $4, now())`,
      [base.leadId, base.produtoId, base.conversaId, status],
    );
  await visita('agendada');
  await assert.rejects(visita('agendada'), violaUnico);
  await visita('cancelada');
  await visita('realizada');
});

test('recusa Qualificacoes repetida para o mesmo lead e produto', async () => {
  const qualificacao = () =>
    pool.query(
      `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now())`,
      [base.leadId, base.produtoId],
    );
  await qualificacao();
  await assert.rejects(qualificacao(), violaUnico);
});

test('recusa waMessageId repetido', async () => {
  const mensagem = () =>
    pool.query(
      `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, "waMessageId", "updatedAt")
       VALUES (gen_random_uuid(), $1, 'entrada', 'lead', 'wamid.X', now())`,
      [base.conversaId],
    );
  await mensagem();
  await assert.rejects(mensagem(), violaUnico);
});

// Catálogo em três camadas (A19, A20).
async function inserirPersona(produtoId: string, codigo: string, padrao = false) {
  const { rows } = await pool.query(
    `INSERT INTO "PerfisComprador" (id, "produtoId", codigo, nome, padrao, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $2, $3, now()) RETURNING id`,
    [produtoId, codigo, padrao],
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

const violaFk = { code: '23503' };

test('recusa 2 personas padrão no mesmo produto (A19)', async () => {
  await inserirPersona(base.produtoId, 'padrao', true);
  await assert.rejects(inserirPersona(base.produtoId, 'padrao_2', true), violaUnico);
  await inserirPersona(base.produtoId, 'casal');
  await inserirPersona(base.produtoId, 'servidor');
});

test('aceita persona de mesmo código em produtos diferentes, sem cadastro global (A19)', async () => {
  await inserirPersona(base.produtoId, 'casal');
  await inserirPersona(await outroProduto(), 'casal');
  await assert.rejects(inserirPersona(base.produtoId, 'casal'), violaUnico);
});

test('recusa anúncio ligado a persona de outro produto (A20)', async () => {
  const personaDeOutro = await inserirPersona(await outroProduto(), 'casal');
  const anuncio = (perfilId: string) =>
    pool.query(
      `INSERT INTO "AnunciosMeta" (id, "sourceId", "produtoId", "perfilCompradorId", "updatedAt")
       VALUES (gen_random_uuid(), gen_random_uuid()::text, $1, $2, now())`,
      [base.produtoId, perfilId],
    );
  await assert.rejects(anuncio(personaDeOutro), violaFk);
  await anuncio(await inserirPersona(base.produtoId, 'casal'));
});

test('recusa qualificação com persona observada de outro produto (A23)', async () => {
  const personaDeOutro = await inserirPersona(await outroProduto(), 'casal');
  await assert.rejects(
    pool.query(
      `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", "perfilCompradorId", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, now())`,
      [base.leadId, base.produtoId, personaDeOutro],
    ),
    violaFk,
  );
});

test('recusa política repetida e categoria repetida no mesmo produto (A19)', async () => {
  const politica = () =>
    pool.query(
      `INSERT INTO "PoliticasProduto" (id, "produtoId", tipo, valor, exposicao, "updatedAt")
       VALUES (gen_random_uuid(), $1, 'composicao_renda', '{}', 'reativo', now())`,
      [base.produtoId],
    );
  await politica();
  await assert.rejects(politica(), violaUnico);

  const categoria = () =>
    pool.query(
      `INSERT INTO "CategoriasUnidade" (id, "produtoId", codigo, "rotuloCliente", "updatedAt")
       VALUES (gen_random_uuid(), $1, 'HIS-2', 'até 6 salários mínimos', now())`,
      [base.produtoId],
    );
  await categoria();
  await assert.rejects(categoria(), violaUnico);
});
