// Tasks sincronizarAnuncios e buscarAnuncio: AnunciosMeta acompanha a conta de anúncios (A41).
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../../packages/domain/test/integration/banco.ts';
import { criarDb, relogioFixo, type AnuncioDaMeta } from '@thrust/domain';
import { criarCanalSimulador } from '@thrust/channel';
import { criarTasks, type Dependencias } from '../../src/tasks/index.ts';
import { helpersFalsos } from './apoio.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const relogio = relogioFixo(new Date('2026-11-30T15:00:00Z'));
const SOLTO: AnuncioDaMeta = {
  id: 'ad-1',
  nome: 'Anúncio 1',
  conjunto: null,
  campanha: 'Campanha 1',
  texto: 'Texto',
  cta: null,
  mensagemPronta: null,
};

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const tasks = (anuncios?: Dependencias['anuncios']) =>
  criarTasks({
    db,
    relogio,
    canal: criarCanalSimulador(),
    modelo: {} as never,
    modelos: new Map(),
    workerId: 'A',
    anuncios,
  });
const linhas = async () =>
  (await pool.query(`SELECT "sourceId", campanha, "sincronizadoEm" FROM "AnunciosMeta" ORDER BY "sourceId"`)).rows;
const criarVazio = async (sourceId: string) =>
  (
    await pool.query(
      `INSERT INTO "AnunciosMeta" (id, "sourceId", "updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING id`,
      [sourceId],
    )
  ).rows[0].id as string;

test('sincronizarAnuncios grava o que a conta lista', async () => {
  await tasks({ listar: async () => [SOLTO], buscar: async () => null }).sincronizarAnuncios!({}, helpersFalsos());
  assert.deepEqual(await linhas(), [{ sourceId: 'ad-1', campanha: 'Campanha 1', sincronizadoEm: relogio.agora() }]);
});

test('sem a conta de anúncios configurada, as duas tasks não fazem nada', async () => {
  const anuncioId = await criarVazio('ad-1');
  await tasks().sincronizarAnuncios!({}, helpersFalsos());
  await tasks().buscarAnuncio!({ anuncioId }, helpersFalsos());
  await tasks({ buscar: async () => SOLTO }).sincronizarAnuncios!({}, helpersFalsos());
  assert.deepEqual(await linhas(), [{ sourceId: 'ad-1', campanha: null, sincronizadoEm: null }]);
});

test('buscarAnuncio preenche o anúncio que a entrada criou vazio', async () => {
  const anuncioId = await criarVazio('ad-1');
  const pedidos: string[] = [];
  const buscar = async (sourceId: string) => {
    pedidos.push(sourceId);
    return SOLTO;
  };
  await tasks({ buscar }).buscarAnuncio!({ anuncioId }, helpersFalsos());
  assert.deepEqual(pedidos, ['ad-1']);
  assert.deepEqual(await linhas(), [{ sourceId: 'ad-1', campanha: 'Campanha 1', sincronizadoEm: relogio.agora() }]);
});

test('se a Meta falha, a task falha e o anúncio fica como estava', async () => {
  const anuncioId = await criarVazio('ad-1');
  const falha = async () => {
    throw new Error('busca do anúncio recusada: HTTP 500');
  };
  await assert.rejects(async () => tasks({ buscar: falha }).buscarAnuncio!({ anuncioId }, helpersFalsos()), /HTTP 500/);
  await assert.rejects(
    async () => tasks({ buscar: falha, listar: falha }).sincronizarAnuncios!({}, helpersFalsos()),
    /HTTP 500/,
  );
  assert.deepEqual(await linhas(), [{ sourceId: 'ad-1', campanha: null, sincronizadoEm: null }]);
});
