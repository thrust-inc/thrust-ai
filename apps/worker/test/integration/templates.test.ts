// Task sincronizarTemplates: a tabela Templates acompanha a lista da Meta, sem comando manual.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../../packages/domain/test/integration/banco.ts';
import { criarDb, relogioFixo, CTX_SISTEMA, type TemplateDaMeta } from '@thrust/domain';
import { criarCanalSimulador } from '@thrust/channel';
import { criarTasks, type Dependencias } from '../../src/tasks/index.ts';
import { helpersFalsos } from './apoio.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-11-30T15:00:00Z'));
const WABA = 'waba-1';
const LEMBRETE: TemplateDaMeta = {
  nome: 'visita_lembrete',
  idioma: 'pt_BR',
  categoria: 'UTILITY',
  status: 'APPROVED',
  corpo: 'Oi, {{nome}}!',
};

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await db.cliente(CTX_SISTEMA).waAccounts.create({ data: { wabaId: WABA, phoneNumberId: 'numero-1' } });
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const rodar = async (templates?: Dependencias['templates']): Promise<void> => {
  const tasks = criarTasks({
    db,
    relogio,
    canal: criarCanalSimulador(),
    modelo: {} as never,
    modelos: new Map(),
    workerId: 'A',
    templates,
  });
  await tasks.sincronizarTemplates!({}, helpersFalsos());
};
const linhas = async () =>
  (await pool.query(`SELECT nome, "statusAprovacao" FROM "Templates" ORDER BY nome`)).rows.map((t) => [
    t.nome,
    t.statusAprovacao,
  ]);

test('grava na tabela o que a Meta lista para a conta', async () => {
  await rodar({ wabaId: WABA, listar: async () => [LEMBRETE] });
  assert.deepEqual(await linhas(), [['visita_lembrete', 'aprovado']]);
});

test('se a listagem falha, a task falha e a tabela fica como estava', async () => {
  await rodar({ wabaId: WABA, listar: async () => [LEMBRETE] });
  await assert.rejects(
    rodar({
      wabaId: WABA,
      listar: async () => {
        throw new Error('listagem de templates recusada: HTTP 500');
      },
    }),
    /HTTP 500/,
  );
  assert.deepEqual(await linhas(), [['visita_lembrete', 'aprovado']]);
});

test('sem o canal real configurado, a task não faz nada', async () => {
  await rodar(undefined);
  assert.deepEqual(await linhas(), []);
});
