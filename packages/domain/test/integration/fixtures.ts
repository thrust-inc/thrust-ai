// Dados mínimos para os testes: tenant, produto, lead, conversa.
import type pg from 'pg';

export async function criarBase(pool: pg.Pool) {
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
  const tenant = await q(
    `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Incorporadora X', 'incorporadora', now()) RETURNING id`,
  );
  const produto = await q(
    `INSERT INTO "Produtos" (id, "tenantId", nome, "financiamentosAceitos", "regioesAtendidas", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'Residencial Teste', '{}', '{}', now()) RETURNING id`,
    [tenant.id],
  );
  const wa = await q(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'waba', 'phone-1', now()) RETURNING id`,
  );
  const lead = await q(
    `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511999990000', now()) RETURNING id`,
  );
  const conversa = await q(
    `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
    [lead.id, wa.id],
  );
  return {
    tenantId: tenant.id as string,
    produtoId: produto.id as string,
    waAccountId: wa.id as string,
    leadId: lead.id as string,
    conversaId: conversa.id as string,
  };
}

export async function inserirTurn(pool: pg.Pool, conversaId: string, status: string, runAt = new Date(0)) {
  const { rows } = await pool.query(
    `INSERT INTO "Turns" (id, "conversaId", trigger, status, "runAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'mensagem_lead', $2, $3, now()) RETURNING id`,
    [conversaId, status, runAt],
  );
  return rows[0].id as string;
}

export async function inserirMensagemSaida(pool: pg.Pool, conversaId: string, status: string, createdAt = new Date()) {
  const { rows } = await pool.query(
    `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, status, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'saida', 'agente', 'oi', $2, $3, now()) RETURNING id`,
    [conversaId, status, createdAt],
  );
  return rows[0].id as string;
}
