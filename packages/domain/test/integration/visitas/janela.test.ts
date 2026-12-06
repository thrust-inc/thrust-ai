import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, novoPool } from '../banco.ts';
import { criarDb, relogioFixo, lerArquivoProduto, importarProduto, obterJanelaVisitas } from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Segunda-feira, 30/11/2026, 8h em Manaus.
const relogio = relogioFixo(new Date('2026-11-30T12:00:00Z'));
const arquivo = (nome: string) => lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto(nome), 'utf8')));
let mirante: string;
let tbv: string;

before(async () => {
  await recriarBanco();
  mirante = (await importarProduto(db, arquivo('ficticio-mirante-do-rio.json'), relogio)).produtoId;
  tbv = (await importarProduto(db, arquivo('torre-bela-vista.json'), relogio)).produtoId;
  // Bloqueio na terça, das 10h às 12h em Manaus.
  await pool.query(
    `INSERT INTO "BloqueiosVisita" (id, "produtoId", inicio, fim, motivo, "updatedAt")
     VALUES (gen_random_uuid(), $1, '2026-12-01T14:00:00Z', '2026-12-01T16:00:00Z', 'manutenção', now())`,
    [mirante],
  );
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

test('horários livres agrupados por dia, no fuso do produto (A7)', async () => {
  const r = await obterJanelaVisitas(db.cliente(), mirante, relogio);
  assert.ok(r.ok);
  assert.equal(r.fuso, 'America/Manaus');
  const [hoje, terca] = r.dias;
  assert.deepEqual([hoje!.data, hoje!.diaSemana], ['2026-11-30', 'segunda-feira']);
  assert.equal(hoje!.horarios[0], '2026-11-30T10:00:00-04:00', 'janela das 10h às 19h');
  assert.equal(hoje!.horarios.at(-1), '2026-11-30T18:00:00-04:00');
  assert.ok(!terca!.horarios.includes('2026-12-01T10:00:00-04:00'), 'bloqueio');
  assert.ok(!terca!.horarios.includes('2026-12-01T11:00:00-04:00'), 'bloqueio');
  assert.equal(terca!.horarios[0], '2026-12-01T12:00:00-04:00');
  assert.equal(r.dias.length, 14, 'de 30/11 a 13/12: em 14/12 a janela abre às 10h, depois do horizonte das 8h');
  assert.equal(r.dias.at(-1)!.data, '2026-12-13');
});

test('produto que não está ativo não tem horários', async () => {
  await pool.query(`UPDATE "Produtos" SET status = 'rascunho' WHERE id = $1`, [tbv]);
  const r = await obterJanelaVisitas(db.cliente(), tbv, relogio);
  assert.ok(!r.ok);
  assert.equal(r.codigo, 'parametro_invalido');
});
