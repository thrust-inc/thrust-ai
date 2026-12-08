// Regras do banco para o módulo de usuários: convites e papéis.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';

const pool = novoPool();

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(() => pool.end());

const violaUnico = { code: '23505' };

async function inserir(sql: string, valores: unknown[]): Promise<string> {
  const { rows } = await pool.query(sql, valores);
  return rows[0].id;
}

const tenant = (nome: string) =>
  inserir(
    `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), $1, 'imobiliaria', now()) RETURNING id`,
    [nome],
  );
const usuario = (email: string) =>
  inserir(
    `INSERT INTO "Users" (id, nome, email, "updatedAt") VALUES (gen_random_uuid(), 'Pessoa', $1, now()) RETURNING id`,
    [email],
  );
const papel = (tenantId: string | null, nome: string, administrador = false) =>
  inserir(
    `INSERT INTO "Roles" (id, "tenantId", nome, administrador, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING id`,
    [tenantId, nome, administrador],
  );
const convite = (tenantId: string, roleId: string, email: string, convidadoPor: string, status = 'pendente') =>
  inserir(
    `INSERT INTO "Convites" (id, "tenantId", "roleId", email, status, "convidadoPorUserId", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4::"StatusConvite", $5, now()) RETURNING id`,
    [tenantId, roleId, email, status, convidadoPor],
  );

test('recusa 2 convites pendentes para o mesmo e-mail no mesmo tenant', async () => {
  const [t, quem] = [await tenant('A'), await usuario('admin@a.test')];
  const p = await papel(t, 'Administrador', true);
  await convite(t, p, 'nova@a.test', quem);
  await assert.rejects(convite(t, p, 'nova@a.test', quem), violaUnico);
});

test('aceita convite pendente para o mesmo e-mail em outro tenant, e outro depois de revogado ou aceito', async () => {
  const [a, b, quem] = [await tenant('A'), await tenant('B'), await usuario('admin@a.test')];
  const [pa, pb] = [await papel(a, 'Administrador', true), await papel(b, 'Administrador', true)];
  await convite(a, pa, 'nova@a.test', quem, 'revogado');
  await convite(a, pa, 'nova@a.test', quem, 'aceito');
  await convite(a, pa, 'nova@a.test', quem);
  await convite(b, pb, 'nova@a.test', quem);
});

test('recusa o mesmo hash de token em dois convites', async () => {
  const [t, quem] = [await tenant('A'), await usuario('admin@a.test')];
  const p = await papel(t, 'Administrador', true);
  const [c1, c2] = [await convite(t, p, 'um@a.test', quem), await convite(t, p, 'dois@a.test', quem)];
  await pool.query(`UPDATE "Convites" SET "tokenHash" = 'h' WHERE id = $1`, [c1]);
  await assert.rejects(pool.query(`UPDATE "Convites" SET "tokenHash" = 'h' WHERE id = $1`, [c2]), violaUnico);
});

test('apagar o papel deixa o convite sem papel', async () => {
  const [t, quem] = [await tenant('A'), await usuario('admin@a.test')];
  const p = await papel(t, 'Operador');
  const c = await convite(t, p, 'nova@a.test', quem, 'revogado');
  await pool.query(`DELETE FROM "Roles" WHERE id = $1`, [p]);
  const { rows } = await pool.query(`SELECT "roleId" FROM "Convites" WHERE id = $1`, [c]);
  assert.equal(rows[0].roleId, null);
});

test('recusa 2 papéis administrador no mesmo tenant', async () => {
  const [a, b] = [await tenant('A'), await tenant('B')];
  await papel(a, 'Administrador', true);
  await assert.rejects(papel(a, 'Outro administrador', true), violaUnico);
  await papel(a, 'Operador');
  await papel(b, 'Administrador', true);
});

test('recusa 2 papéis com o mesmo nome no mesmo tenant', async () => {
  const [a, b] = [await tenant('A'), await tenant('B')];
  await papel(a, 'Operador');
  await assert.rejects(papel(a, 'Operador'), violaUnico);
  await papel(b, 'Operador');
});
