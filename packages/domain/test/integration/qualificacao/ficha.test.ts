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
  registrarFicha,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const arquivo = (nome: string) => lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto(nome), 'utf8')));
let aurora: string;
let mirante: string;
let leadId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  aurora = (await importarProduto(db, arquivo('ficticio-jardim-aurora.json'), relogio)).produtoId;
  mirante = (await importarProduto(db, arquivo('ficticio-mirante-do-rio.json'), relogio)).produtoId;
  leadId = (
    await pool.query(
      `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511', now()) RETURNING id`,
    )
  ).rows[0].id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const tx = <T>(fn: (t: Parameters<Parameters<ReturnType<typeof db.cliente>['$transaction']>[0]>[0]) => Promise<T>) =>
  db.cliente(CTX_AGENTE).$transaction(fn);
const qualificacao = async (produtoId: string) =>
  (
    await pool.query(
      `SELECT q.*, p.codigo AS persona FROM "Qualificacoes" q LEFT JOIN "PerfisComprador" p ON p.id = q."perfilCompradorId"
       WHERE q."leadId" = $1 AND q."produtoId" = $2`,
      [leadId, produtoId],
    )
  ).rows[0];

test('definirPerfilComprador grava a persona do lead, que precisa ser uma persona ativa do produto', async () => {
  const r = await tx((t) =>
    definirPerfilComprador(t, { leadId, produtoId: aurora, perfil: 'familia_crescendo' }, relogio),
  );
  assert.ok(r.ok);
  assert.equal((await qualificacao(aurora)).persona, 'familia_crescendo');

  const errado = await tx((t) =>
    definirPerfilComprador(t, { leadId, produtoId: aurora, perfil: 'investidor_temporada' }, relogio),
  );
  assert.ok(!errado.ok);
  assert.equal(errado.codigo, 'parametro_invalido');
  assert.match(errado.orientacao, /primeiro_imovel/, 'a orientação traz os perfis do produto');
  assert.equal((await qualificacao(aurora)).persona, 'familia_crescendo');

  // O agente pode redefinir, e persona pausada não é opção.
  assert.ok(
    (await tx((t) => definirPerfilComprador(t, { leadId, produtoId: aurora, perfil: 'primeiro_imovel' }, relogio))).ok,
  );
  assert.equal((await qualificacao(aurora)).persona, 'primeiro_imovel');
  await pool.query(`UPDATE "PerfisComprador" SET status = 'pausada' WHERE codigo = 'familia_crescendo'`);
  const pausada = await tx((t) =>
    definirPerfilComprador(t, { leadId, produtoId: aurora, perfil: 'familia_crescendo' }, relogio),
  );
  assert.ok(!pausada.ok);
  assert.doesNotMatch(pausada.orientacao, /familia_crescendo/);
});

test('a ficha se preenche aos poucos, sem apagar o que já foi registrado (A23)', async () => {
  await tx((t) =>
    registrarFicha(
      t,
      {
        leadId,
        produtoId: aurora,
        ficha: {
          nivelIntencao: 'medio',
          objecoes: ['preço da entrada'],
          tipologiaInteresse: '2 dormitórios com varanda',
        },
      },
      relogio,
    ),
  );
  await tx((t) =>
    registrarFicha(
      t,
      {
        leadId,
        produtoId: aurora,
        ficha: {
          nivelIntencao: 'alto',
          valoriza: 'lazer para o filho',
          pontosVerificar: ['unidade de canto'],
          abordagemSugerida: 'mostrar a varanda',
          resumo: 'Casal com um filho, sai do aluguel.',
          extras: { idadeFilhos: '3 anos' },
        },
      },
      relogio,
    ),
  );
  const q = await qualificacao(aurora);
  assert.equal(q.nivelIntencao, 'alto');
  assert.deepEqual(q.objecoes, ['preço da entrada']);
  assert.equal(q.tipologiaInteresse, '2 dormitórios com varanda', 'o interesse fica pelo nome da planta');
  assert.equal(q.valoriza, 'lazer para o filho');
  assert.deepEqual(q.pontosVerificar, ['unidade de canto']);
  assert.equal(q.abordagemSugerida, 'mostrar a varanda');
  assert.deepEqual(q.extras, { idadeFilhos: '3 anos' });
});

test('os extras se somam aos já registrados', async () => {
  const gravar = (extras: Record<string, string>) =>
    tx((t) => registrarFicha(t, { leadId, produtoId: mirante, ficha: { extras } }, relogio));
  await gravar({ empresa: 'Fictícia' });
  await gravar({ quantidadeUnidades: '2' });
  assert.deepEqual((await qualificacao(mirante)).extras, { empresa: 'Fictícia', quantidadeUnidades: '2' });
});

test('tipologia que não é do produto e nível de intenção fora da lista são parametro_invalido', async () => {
  const r1 = await tx((t) =>
    registrarFicha(t, { leadId, produtoId: aurora, ficha: { tipologiaInteresse: 'cobertura' } }, relogio),
  );
  assert.equal(r1.ok ? null : r1.codigo, 'parametro_invalido');
  const r2 = await tx((t) =>
    registrarFicha(t, { leadId, produtoId: aurora, ficha: { nivelIntencao: 'altissimo' as never } }, relogio),
  );
  assert.equal(r2.ok ? null : r2.codigo, 'parametro_invalido');
});
