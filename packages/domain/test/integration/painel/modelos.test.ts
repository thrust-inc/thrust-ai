// A aba Modelos do painel, fase 1: a definição é lida como está no arquivo, e só as retomadas são
// editadas, gravadas no banco. Tudo atrás da permissão de gerir atendimento, que é da plataforma.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, MODELOS_DE_TESTE } from '../conversa.ts';
import { ctxAdmin } from './apoio.ts';
import {
  criarDb,
  relogioFixo,
  listarModelos,
  obterModelo,
  salvarRetomadas,
  lerRetomadas,
  ErroSemPermissao,
  type CtxUsuario,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let ctx: CtxUsuario;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  const { produtoId, waAccountId } = await criarCanal(pool);
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $1`, [produtoId]);
  for (const [nome, status] of [
    ['retomada_2', 'aprovado'],
    ['retomada_1', 'aprovado'],
    ['retomada_velha', 'rejeitado'],
  ]) {
    await pool.query(
      `INSERT INTO "Templates" (id, "waAccountId", nome, idioma, categoria, corpo, "statusAprovacao", finalidade, "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, 'pt_BR', 'MARKETING', 'Oi, {{nome}}!', $3, 'outra', now())`,
      [waAccountId, nome, status],
    );
  }
  relogio = relogioFixo(T0);
  ctx = await ctxAdmin(db, relogio);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const LISTA = [
  { prazoMinutos: 20 * 60, template: null, orientacao: 'Retomar a dúvida que ficou aberta.' },
  { prazoMinutos: 3 * 24 * 60, template: 'retomada_2', orientacao: null },
];
const salvar = (lista: unknown, c = ctx, codigo = 'teste') =>
  salvarRetomadas(db, c, codigo, lista, MODELOS_DE_TESTE, relogio);

test('a lista traz cada modelo lido, com a versão e os produtos que o usam', async () => {
  assert.deepEqual(await listarModelos(db, ctx, MODELOS_DE_TESTE), [
    {
      codigo: 'teste',
      nome: 'Modelo de teste',
      versao: MODELOS_DE_TESTE.get('teste')!.versao,
      produtos: ['Residencial Teste'],
    },
  ]);
});

test('o modelo aberto traz a definição do arquivo, as retomadas do banco e os templates aprovados para escolher', async () => {
  assert.ok((await salvar(LISTA)).ok);
  const m = await obterModelo(db, ctx, 'teste', MODELOS_DE_TESTE);
  assert.ok(m);
  assert.equal(m.definicao.objetivos[0]!.chave, 'nome');
  assert.deepEqual(m.retomadas, LISTA);
  assert.deepEqual(m.templates, ['retomada_1', 'retomada_2']);
  assert.equal(await obterModelo(db, ctx, 'outro', MODELOS_DE_TESTE), null);
});

test('salvar troca a lista inteira, na ordem, e grava quem alterou', async () => {
  assert.ok((await salvar(LISTA)).ok);
  assert.ok((await salvar([LISTA[0]!])).ok);
  assert.deepEqual(await lerRetomadas(db.cliente(), 'teste'), [LISTA[0]]);
  const linha = (await pool.query(`SELECT ordem, "updatedBy" FROM "Retomadas"`)).rows;
  assert.deepEqual(linha, [{ ordem: 1, updatedBy: ctx.userId }]);
  const eventos = (await pool.query(`SELECT "userId", "entidadeId" FROM "Eventos" WHERE tipo = 'retomadas_alteradas'`))
    .rows;
  assert.deepEqual(eventos, [
    { userId: ctx.userId, entidadeId: 'teste' },
    { userId: ctx.userId, entidadeId: 'teste' },
  ]);
  // A lista vazia desliga as retomadas do modelo.
  assert.ok((await salvar([])).ok);
  assert.deepEqual(await lerRetomadas(db.cliente(), 'teste'), []);
});

test('a lista que quebra uma regra não é gravada, e a recusa diz qual retomada e por quê', async () => {
  assert.ok((await salvar(LISTA)).ok);
  assert.deepEqual(await salvar([{ prazoMinutos: 25 * 60, template: null, orientacao: null }]), {
    ok: false,
    codigo: 'invalida',
    problemas: [{ ordem: 1, problema: 'template_obrigatorio' }],
  });
  assert.deepEqual(await salvar([LISTA[1]!, LISTA[0]!]), {
    ok: false,
    codigo: 'invalida',
    problemas: [{ ordem: 2, problema: 'prazo_fora_de_ordem' }],
  });
  // O template precisa estar aprovado na conta.
  for (const template of ['retomada_velha', 'nao_existe']) {
    assert.deepEqual(await salvar([{ prazoMinutos: 60, template, orientacao: null }]), {
      ok: false,
      codigo: 'invalida',
      problemas: [{ ordem: 1, problema: 'template_desconhecido' }],
    });
  }
  for (const torta of [null, 'texto', [{ prazoMinutos: '20h' }], [{ prazoMinutos: 60, template: 3 }]]) {
    const r = await salvar(torta);
    assert.equal(r.ok ? null : r.codigo, 'invalida', JSON.stringify(torta));
  }
  assert.deepEqual(await lerRetomadas(db.cliente(), 'teste'), LISTA);
});

test('texto em branco vira vazio, e modelo que não existe não recebe retomadas', async () => {
  assert.ok((await salvar([{ prazoMinutos: 60, template: '  ', orientacao: ' Retomar. ' }])).ok);
  assert.deepEqual(await lerRetomadas(db.cliente(), 'teste'), [
    { prazoMinutos: 60, template: null, orientacao: 'Retomar.' },
  ]);
  assert.deepEqual(await salvar(LISTA, ctx, 'outro'), { ok: false, codigo: 'nao_encontrado' });
});

test('sem a permissão de gerir atendimento, nada é lido nem gravado', async () => {
  const semPermissao = { ...ctx, permissoes: ctx.permissoes.filter((p) => p !== 'atendimento.gerir') };
  await assert.rejects(() => listarModelos(db, semPermissao, MODELOS_DE_TESTE), ErroSemPermissao);
  await assert.rejects(() => obterModelo(db, semPermissao, 'teste', MODELOS_DE_TESTE), ErroSemPermissao);
  await assert.rejects(() => salvar(LISTA, semPermissao), ErroSemPermissao);
});

test('a lista que já está salva com template fora da conta continua editável: só o template trocado é conferido', async () => {
  // Como a configuração inicial, que entra pela migration antes de os templates existirem na conta.
  await pool.query(
    `INSERT INTO "Retomadas" (id, modelo, ordem, "prazoMinutos", template, "updatedAt")
     VALUES (gen_random_uuid(), 'teste', 1, 4320, 'retomada_3', now())`,
  );
  // Mudar o prazo, mantendo o template, é aceito.
  assert.ok((await salvar([{ prazoMinutos: 5760, template: 'retomada_3', orientacao: null }])).ok);
  // Ligar outro template que não está aprovado continua recusado.
  assert.deepEqual(await salvar([{ prazoMinutos: 5760, template: 'nao_existe', orientacao: null }]), {
    ok: false,
    codigo: 'invalida',
    problemas: [{ ordem: 1, problema: 'template_desconhecido' }],
  });
});
