// Worker: Graphile Worker com conexão direta (o LISTEN não funciona no pool em modo transaction).
import { run } from 'graphile-worker';
import { criarDb, criarPool } from '@thrust/domain';
import { lerConfig } from './config.ts';
import { criarTasks, CRONTAB } from './tasks/index.ts';

const config = lerConfig(process.env);
const pool = criarPool(config.url, config.poolMax, config.ca);
const db = criarDb(pool);

const runner = await run({
  pgPool: pool,
  concurrency: config.concorrencia,
  taskList: criarTasks({ db }),
  crontab: CRONTAB,
});

// O Graphile trata SIGTERM e SIGINT: para de pegar jobs, sinaliza abortSignal e libera os dele.
await runner.promise.finally(() => db.fechar());
