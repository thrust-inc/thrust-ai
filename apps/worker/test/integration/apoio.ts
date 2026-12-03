// Executor de jobs para os testes: roda as tasks reais em sequência, com o relógio do teste.
// O Graphile de verdade compara run_at com o now() do banco; aqui vale o relógio injetado.
import type { TaskList } from 'graphile-worker';
import type { Db, Relogio } from '@thrust/domain';

export function helpersFalsos(signal = new AbortController().signal) {
  const nada = () => {};
  return {
    abortSignal: signal,
    logger: { debug: nada, info: nada, warn: nada, error: nada, scope: () => ({}) },
    job: {},
  } as never;
}

/** Tira o próximo job vencido da fila do Graphile, ou nada. */
export async function proximoJob(db: Db, ate: Date) {
  const { rows } = await db.pool.query<{ identifier: string; payload: unknown }>(
    `DELETE FROM graphile_worker._private_jobs j
      USING graphile_worker._private_tasks t
      WHERE t.id = j.task_id
        AND j.id = (SELECT id FROM graphile_worker._private_jobs
                     WHERE run_at <= $1 AND locked_at IS NULL
                     ORDER BY priority, run_at, id LIMIT 1)
      RETURNING t.identifier, j.payload`,
    [ate],
  );
  return rows[0] ?? null;
}

/** Roda os jobs vencidos até a fila esvaziar. Devolve as tasks executadas, em ordem. */
export async function drenar(db: Db, tasks: TaskList, relogio: Relogio): Promise<string[]> {
  const executadas: string[] = [];
  for (let job = await proximoJob(db, relogio.agora()); job; job = await proximoJob(db, relogio.agora())) {
    const task = tasks[job.identifier];
    if (!task) throw new Error(`task sem handler: ${job.identifier}`);
    await task(job.payload, helpersFalsos());
    executadas.push(job.identifier);
  }
  return executadas;
}
