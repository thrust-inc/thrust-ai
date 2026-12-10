// Apoio dos testes do painel: o admin da Thrust com o seu ctx, e inserções diretas de visita,
// qualificação e aviso, sem passar pelo agente.
import type pg from 'pg';
import { resolverCtxUsuario, semearAdmin, type CtxUsuario, type Db, type Relogio } from '../../../src/index.ts';

export const ADMIN = { email: 'admin@thrust.test', nome: 'Admin Thrust', senha: 'senha-longa-do-admin' };

/** Admin da plataforma, com todas as permissões. */
export async function ctxAdmin(db: Db, relogio: Relogio): Promise<CtxUsuario> {
  const { userId } = await semearAdmin(db, ADMIN, relogio);
  return resolverCtxUsuario(db, userId);
}

export async function inserirLeadComConversa(pool: pg.Pool, waAccountId: string, telefone: string, nome?: string) {
  const lead = (
    await pool.query(
      `INSERT INTO "Leads" (id, telefone, "nomePerfil", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
      [telefone, nome ?? null],
    )
  ).rows[0];
  const conversa = (
    await pool.query(
      `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`,
      [lead.id, waAccountId],
    )
  ).rows[0];
  return { leadId: lead.id as string, conversaId: conversa.id as string };
}

export async function inserirProduto(pool: pg.Pool, tenantId: string, nome: string): Promise<string> {
  const { rows } = await pool.query(
    `INSERT INTO "Produtos" (id, "tenantId", nome, "financiamentosAceitos", "regioesAtendidas", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, '{}', '{}', now()) RETURNING id`,
    [tenantId, nome],
  );
  return rows[0].id as string;
}

export async function inserirVisita(
  pool: pg.Pool,
  p: { leadId: string; produtoId: string; conversaId: string; dataHora: Date; status?: string },
): Promise<string> {
  const { rows } = await pool.query(
    `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", status, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now()) RETURNING id`,
    [p.leadId, p.produtoId, p.conversaId, p.dataHora, p.status ?? 'agendada'],
  );
  return rows[0].id as string;
}

export async function inserirQualificacao(
  pool: pg.Pool,
  p: { leadId: string; produtoId: string; status?: string; resumo?: string; updatedAt?: Date },
): Promise<string> {
  const { rows } = await pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, resumo, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5) RETURNING id`,
    [p.leadId, p.produtoId, p.status ?? 'qualificado', p.resumo ?? null, p.updatedAt ?? new Date()],
  );
  return rows[0].id as string;
}

export async function inserirAviso(
  pool: pg.Pool,
  p: {
    tenantId: string;
    conversaId: string;
    tipo: 'handoff' | 'visita_nova' | 'indicacao_pendente';
    visitaId?: string;
    payload?: unknown;
    createdAt?: Date;
  },
): Promise<string> {
  const { rows } = await pool.query(
    `INSERT INTO "Notificacoes" (id, "tenantId", "conversaId", "visitaId", tipo, payload, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, now()) RETURNING id`,
    [
      p.tenantId,
      p.conversaId,
      p.visitaId ?? null,
      p.tipo,
      p.payload === undefined ? null : JSON.stringify(p.payload),
      p.createdAt ?? new Date(),
    ],
  );
  return rows[0].id as string;
}

export async function avisos(pool: pg.Pool) {
  return (await pool.query(`SELECT * FROM "Notificacoes" ORDER BY "createdAt", id`)).rows;
}
