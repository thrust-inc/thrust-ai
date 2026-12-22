// Indicação entre produtos (A37): a trava. A busca do agente saiu com os modelos de atendimento: quem
// indica outro produto é o especialista.
// Massa: Jardim Aurora (todos) e Bosque Aurora (mesma_incorporadora), da Alfa, com a Alameda Alfa
// (nenhum); Mirante do Rio (todos) e Porto Beta (mesma_incorporadora), da Beta.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  lerArquivoProduto,
  importarProduto,
  podeIrParaProduto,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const ler = (nome: string) => JSON.parse(readFileSync(urlDoProduto(nome), 'utf8'));
let relogio: ReturnType<typeof relogioFixo>;
let ids: Record<string, string>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(T0);
  const canal = await criarCanal(pool);
  await pool.query(`UPDATE "Produtos" SET status = 'rascunho' WHERE id = $1`, [canal.produtoId]);
  ids = {};
  const importar = async (arquivo: unknown) => {
    const carga = lerArquivoProduto(arquivo);
    ids[carga.produto.codigo] = (await importarProduto(db, carga, relogio)).produtoId;
  };
  for (const nome of ['jardim-aurora', 'bosque-aurora', 'mirante-do-rio']) await importar(ler(`ficticio-${nome}.json`));
  const alameda = ler('ficticio-jardim-aurora.json');
  Object.assign(alameda.produto, { codigo: 'alameda_alfa', nome: 'Alameda Alfa', indicacao: 'nenhum' });
  alameda.anuncios.lista = [{ sourceId: 'ad-alameda' }];
  await importar(alameda);
  const porto = ler('ficticio-mirante-do-rio.json');
  Object.assign(porto.produto, { codigo: 'porto_beta', nome: 'Porto Beta', indicacao: 'mesma_incorporadora' });
  porto.anuncios.lista = [];
  await importar(porto);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const ANUNCIO = { aurora: 'ficticio-aurora-03', bosque: 'ficticio-bosque-03', alameda: 'ad-alameda' } as const;
type Conversa = { id: string; leadId: string };

/** O lead chega pelo anúncio do produto, que vira a origem; sem anúncio, chega sem origem. */
async function chegar(por?: keyof typeof ANUNCIO): Promise<Conversa> {
  await receberTexto(db, relogio, 'oi', por ? { referral: { sourceId: ANUNCIO[por] } } : {});
  relogio.avancar(60_000);
  const c = await conversaDoLead(pool);
  return { id: c.id, leadId: c.leadId };
}
const pode = (c: Conversa, codigo: string) =>
  podeIrParaProduto(db.cliente(CTX_AGENTE), { conversaId: c.id, leadId: c.leadId, produtoId: ids[codigo]! });

// ---------- A trava ----------

test('origem nenhum: o lead fica no produto de origem e não vai para nenhum outro', async () => {
  const c = await chegar('alameda');
  assert.equal(await pode(c, 'alameda_alfa'), true);
  for (const codigo of ['ficticio_jardim_aurora', 'ficticio_bosque_aurora', 'ficticio_mirante_do_rio']) {
    assert.equal(await pode(c, codigo), false, codigo);
  }
});

test('origem mesma_incorporadora: só produto da mesma incorporadora que também permite', async () => {
  const c = await chegar('bosque');
  assert.equal(await pode(c, 'ficticio_jardim_aurora'), true);
  assert.equal(await pode(c, 'alameda_alfa'), false, 'o destino nenhum não é indicado');
  assert.equal(await pode(c, 'ficticio_mirante_do_rio'), false, 'outra incorporadora');
  assert.equal(await pode(c, 'porto_beta'), false);
});

test('origem todos: fica de fora o nenhum e o mesma_incorporadora de outra incorporadora', async () => {
  const c = await chegar('aurora');
  assert.equal(await pode(c, 'ficticio_mirante_do_rio'), true);
  assert.equal(await pode(c, 'ficticio_bosque_aurora'), true);
  assert.equal(await pode(c, 'alameda_alfa'), false);
  assert.equal(await pode(c, 'porto_beta'), false);
});

test('lead sem origem: a trava não se aplica', async () => {
  const c = await chegar();
  for (const codigo of Object.keys(ids)) assert.equal(await pode(c, codigo), true, codigo);
});

test('a regra é a do produto de origem, e não a do produto ativo', async () => {
  const c = await chegar('alameda');
  // A equipe levou o lead para o Mirante pelo painel: a origem continua a Alameda, que não indica.
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $1 WHERE id = $2`, [ids.ficticio_mirante_do_rio, c.id]);
  assert.equal(await pode(c, 'ficticio_jardim_aurora'), false);
});

test('produto em que o lead já tem qualificação ou visita continua permitido', async () => {
  const c = await chegar('alameda');
  await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now())`,
    [c.leadId, ids.ficticio_mirante_do_rio],
  );
  await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", status, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, now(), 'realizada', now())`,
    [c.leadId, ids.ficticio_jardim_aurora, c.id],
  );
  assert.equal(await pode(c, 'ficticio_mirante_do_rio'), true, 'qualificação');
  assert.equal(await pode(c, 'ficticio_jardim_aurora'), true, 'visita');
  assert.equal(await pode(c, 'ficticio_bosque_aurora'), false);
});
