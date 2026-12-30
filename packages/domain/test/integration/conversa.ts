// Utilitários da etapa 2: canal sem lead, eventos de mensagem e leitura de turnos, mensagens e jobs.
// Separado de fixtures.ts porque importa o DOMAIN, e os testes de schema não dependem dele.
import type pg from 'pg';
import {
  lerModelosDeAtendimento,
  registrarEventoEntrada,
  processarEvento,
  type Db,
  type EventoCanal,
  type Referral,
  type Relogio,
} from '../../src/index.ts';

export const PHONE_NUMBER_ID = 'phone-1';
export const TELEFONE_LEAD = '5511988887777';

/** Tenant, produto e número do agente, sem lead nem conversa: a ENTRADA cria os dois. */
export async function criarCanal(pool: pg.Pool) {
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0];
  const tenant = await q(
    `INSERT INTO "Tenants" (id, nome, tipo, "updatedAt") VALUES (gen_random_uuid(), 'Incorporadora X', 'incorporadora', now()) RETURNING id`,
  );
  const produto = await q(
    `INSERT INTO "Produtos" (id, "tenantId", nome, status, "financiamentosAceitos", "regioesAtendidas", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'Residencial Teste', 'ativo', '{}', '{}', now()) RETURNING id`,
    [tenant.id],
  );
  const wa = await q(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'waba', $1, now()) RETURNING id`,
    [PHONE_NUMBER_ID],
  );
  return { tenantId: tenant.id as string, produtoId: produto.id as string, waAccountId: wa.id as string };
}

/** Evento de mensagem já normalizado pelo adaptador do canal, no formato que o DOMAIN recebe. */
export function eventoMensagem(o: {
  texto: string;
  data: Date;
  waMessageId?: string;
  telefone?: string | null;
  bsuid?: string | null;
  nome?: string;
  referral?: Referral;
  opcaoId?: string;
}): EventoCanal {
  return {
    tipo: 'mensagem',
    phoneNumberId: PHONE_NUMBER_ID,
    waMessageId: o.waMessageId ?? `wamid.${crypto.randomUUID()}`,
    dataWhatsapp: o.data,
    de: {
      telefone: o.telefone === undefined ? TELEFONE_LEAD : o.telefone,
      bsuid: o.bsuid ?? null,
      nomePerfil: o.nome ?? 'Marina',
    },
    texto: o.texto,
    ...(o.referral ? { referral: o.referral } : {}),
    ...(o.opcaoId ? { opcaoId: o.opcaoId } : {}),
  };
}

/** O payload gravado em EventosEntrada é JSON: o leitor de teste devolve as datas. */
export function lerEventosTeste(payload: unknown): EventoCanal[] {
  return (payload as Record<string, unknown>[]).map((e) => {
    const data = (campo: string) => (typeof e[campo] === 'string' ? { [campo]: new Date(e[campo]) } : {});
    return { ...e, ...data('dataWhatsapp'), ...data('data') } as EventoCanal;
  });
}

/** Webhook + ENTRADA: grava o evento e o processa, com o relógio do teste. */
export async function receber(db: Db, relogio: Relogio, ...eventos: EventoCanal[]): Promise<string> {
  const { id } = await registrarEventoEntrada(db, eventos, relogio);
  await processarEvento(db, id, { relogio, lerEventos: lerEventosTeste });
  return id;
}

/** Recebe uma mensagem de texto do lead no horário atual do relógio. */
export function receberTexto(
  db: Db,
  relogio: Relogio,
  texto: string,
  extra: Partial<Parameters<typeof eventoMensagem>[0]> = {},
) {
  return receber(db, relogio, eventoMensagem({ texto, data: relogio.agora(), ...extra }));
}

/** Jobs de uma task, lidos nas tabelas internas do Graphile (a view não expõe o payload). */
export async function jobsDa(pool: pg.Pool, task: string) {
  const { rows } = await pool.query<{ payload: Record<string, unknown>; run_at: Date; key: string | null }>(
    `SELECT j.payload, j.run_at, j.key
       FROM graphile_worker._private_jobs j
       JOIN graphile_worker._private_tasks t ON t.id = j.task_id
      WHERE t.identifier = $1
      ORDER BY j.id`,
    [task],
  );
  return rows;
}

export async function apagarJobs(pool: pg.Pool): Promise<void> {
  await pool.query(`DELETE FROM graphile_worker._private_jobs`);
}

export async function conversaDoLead(pool: pg.Pool, telefone = TELEFONE_LEAD) {
  const { rows } = await pool.query(
    `SELECT c.* FROM "Conversas" c JOIN "Leads" l ON l.id = c."leadId" WHERE l.telefone = $1`,
    [telefone],
  );
  return rows[0];
}

export async function turnsDa(pool: pg.Pool, conversaId: string) {
  return (await pool.query(`SELECT * FROM "Turns" WHERE "conversaId" = $1 ORDER BY "createdAt", id`, [conversaId]))
    .rows;
}

export async function mensagensDa(pool: pg.Pool, conversaId: string, direcao?: 'entrada' | 'saida') {
  const { rows } = await pool.query(
    `SELECT * FROM "Mensagens" WHERE "conversaId" = $1 AND ($2::text IS NULL OR direcao::text = $2)
      ORDER BY "createdAt", id`,
    [conversaId, direcao ?? null],
  );
  return rows;
}

/** O modelo de atendimento de teste, como o worker o leria na subida. */
export const MODELOS_DE_TESTE = lerModelosDeAtendimento(new URL('../unit/atendimento/modelos/', import.meta.url));

/**
 * Liga a conversa ao produto do canal e o produto ao modelo de teste: sem isso, o Controle passa a
 * conversa para a equipe, porque o agente só atende produto com modelo de atendimento.
 */
export async function conduzirConversa(pool: pg.Pool, modelo = 'teste'): Promise<void> {
  await pool.query(
    `UPDATE "Produtos" SET "modeloAtendimento" = $1 WHERE nome = 'Residencial Teste' AND "modeloAtendimento" IS NULL`,
    [modelo],
  );
  await pool.query(
    `UPDATE "Conversas" SET "produtoAtivoId" = (SELECT id FROM "Produtos" WHERE nome = 'Residencial Teste')
      WHERE "produtoAtivoId" IS NULL`,
  );
}
