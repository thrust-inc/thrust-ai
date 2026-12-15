// Módulo de fila: as únicas queries com FOR UPDATE SKIP LOCKED e as chamadas a
// graphile_worker.add_job ficam aqui (spec, "Pipeline de entrada"). O schema do Graphile vem de
// GRAPHILE_WORKER_SCHEMA: graphile_worker, ou public no preview (schema.ts).
import { CTX_SISTEMA, type Cliente, type Db, type Relogio } from '../base/index.ts';
import { Prisma } from '../generated/prisma/client.ts';
import { lerSchemaFila } from './schema.ts';

export const PRIORIDADE = Object.freeze({
  /** processarEvento, rodarTurno, enviarMensagem: o lead está esperando. */
  lead: 0,
  /** reconciliarMensagem, enviarEventoMeta. */
  segundoPlano: 10,
});

export const LEASE_TURN_MS = 90_000;
export const LEASE_MENSAGEM_MS = 60_000;

type ExecutorSql = Pick<Cliente, '$queryRaw'>;

export type OpcoesJob = {
  runAt?: Date;
  prioridade?: number;
  jobKey?: string;
  jobKeyMode?: 'replace' | 'preserve_run_at' | 'unsafe_dedupe';
  maxAttempts?: number;
};

/**
 * Enfileira um job dentro da transação recebida: se o commit acontece, o job existe.
 * O payload só carrega ids; a task lê o estado atual no banco.
 */
export async function enfileirar(
  tx: ExecutorSql,
  task: string,
  payload: Record<string, unknown>,
  opcoes: OpcoesJob = {},
): Promise<void> {
  const schema = Prisma.raw(lerSchemaFila());
  await tx.$queryRaw`
    SELECT ${schema}.add_job(
      ${task},
      ${JSON.stringify(payload)}::json,
      run_at => ${opcoes.runAt ?? null}::timestamptz,
      priority => ${opcoes.prioridade ?? PRIORIDADE.lead}::int,
      job_key => ${opcoes.jobKey ?? null}::text,
      job_key_mode => ${opcoes.jobKeyMode ?? null}::text,
      max_attempts => ${opcoes.maxAttempts ?? null}::int
    )`;
}

/**
 * Há um job vivo da task (na fila ou rodando, com tentativas sobrando), pelo job_key ou por
 * um trecho do payload. A manutenção usa para reenfileirar só o que ficou sem job.
 */
export async function existeJob(
  tx: ExecutorSql,
  p: { task: string; key?: string; payload?: Record<string, string> },
): Promise<boolean> {
  const schema = Prisma.raw(lerSchemaFila());
  const linhas = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM ${schema}._private_jobs j
      JOIN ${schema}._private_tasks t ON t.id = j.task_id
     WHERE t.identifier = ${p.task}
       AND j.attempts < j.max_attempts
       AND (${p.key ?? null}::text IS NULL OR j.key = ${p.key ?? null}::text)
       AND (${p.payload ? JSON.stringify(p.payload) : null}::jsonb IS NULL
            OR j.payload::jsonb @> ${p.payload ? JSON.stringify(p.payload) : null}::jsonb)
     LIMIT 1`;
  return linhas.length > 0;
}

/**
 * Pega o Turn pendente vencido da conversa, se não houver outro rodando nela.
 * Grava a lease (90 s) e startedAt (prazo total de 60 s, A4).
 */
export async function pegarTurnPendente(
  db: Db,
  p: { conversaId: string; workerId: string; relogio: Relogio },
): Promise<{ id: string } | null> {
  const agora = p.relogio.agora();
  const lease = new Date(agora.getTime() + LEASE_TURN_MS);
  return db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    await travarConversa(tx, p.conversaId);
    const linhas = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "Turns"
         SET status = 'rodando', "lockedBy" = ${p.workerId}, "lockedUntil" = ${lease}::timestamptz,
             "startedAt" = ${agora}::timestamptz, attempts = attempts + 1, "updatedAt" = ${agora}::timestamptz
       WHERE id = (
         SELECT t.id FROM "Turns" t
          WHERE t."conversaId" = ${p.conversaId}::uuid
            AND t.status = 'pendente'
            AND t."runAt" <= ${agora}::timestamptz
            AND NOT EXISTS (
              SELECT 1 FROM "Turns" r WHERE r."conversaId" = t."conversaId" AND r.status = 'rodando'
            )
          ORDER BY t."runAt"
          LIMIT 1
          FOR UPDATE SKIP LOCKED
       )
      RETURNING id`;
    return linhas[0] ?? null;
  });
}

/**
 * Pega a mensagem de saída pendente mais antiga da conversa, se nenhuma estiver enviando.
 * Mensagens falhou ou incerta não seguram as seguintes. A que espera a repetição de um erro
 * passageiro segura, para a ordem não mudar. Lease de 60 s.
 */
export async function pegarMensagemPendente(
  db: Db,
  p: { conversaId: string; relogio: Relogio },
): Promise<{ id: string } | null> {
  const agora = p.relogio.agora();
  const lease = new Date(agora.getTime() + LEASE_MENSAGEM_MS);
  return db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    await travarConversa(tx, p.conversaId);
    const linhas = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "Mensagens"
         SET status = 'enviando', "lockedUntil" = ${lease}::timestamptz, "updatedAt" = ${agora}::timestamptz
       WHERE id = (
         SELECT m.id FROM "Mensagens" m
          WHERE m."conversaId" = ${p.conversaId}::uuid
            AND m.direcao = 'saida'
            AND m.status = 'pendente'
            AND NOT EXISTS (
              SELECT 1 FROM "Mensagens" e WHERE e."conversaId" = m."conversaId" AND e.status = 'enviando'
            )
          ORDER BY m."createdAt", m.id
          LIMIT 1
          FOR UPDATE SKIP LOCKED
       )
         AND ("proximaTentativaEm" IS NULL OR "proximaTentativaEm" <= ${agora}::timestamptz)
      RETURNING id`;
    return linhas[0] ?? null;
  });
}

/**
 * Serializa a disputa por conversa: a trava da linha da conversa dura só a transação curta,
 * e quem chega depois enxerga o que o primeiro gravou.
 */
export async function travarConversa(tx: ExecutorSql, conversaId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Conversas" WHERE id = ${conversaId}::uuid FOR UPDATE`;
}
