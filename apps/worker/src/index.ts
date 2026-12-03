// Worker: Graphile Worker com conexão direta (o LISTEN não funciona no pool em modo transaction).
import { hostname } from 'node:os';
import { run } from 'graphile-worker';
import { criarDb, criarPool, relogioDoSistema } from '@thrust/domain';
import { criarModeloOpenAI } from '@thrust/agent';
import { criarCanalSimulador } from '@thrust/channel';
import { lerConfig } from './config.ts';
import { criarTasks, CRONTAB } from './tasks/index.ts';

const config = lerConfig(process.env);
const pool = criarPool(config.url, config.poolMax, config.ca);
const db = criarDb(pool);

const modelo = criarModeloOpenAI(config.openai);

// Etapa 2: só o simulador. O adaptador do WhatsApp entra na etapa 4.
const canal = criarCanalSimulador();
const workerId = `${hostname()}:${process.pid}:${crypto.randomUUID().slice(0, 8)}`;

const runner = await run({
  pgPool: pool,
  concurrency: config.concorrencia,
  taskList: criarTasks({ db, relogio: relogioDoSistema, canal, modelo, workerId }),
  crontab: CRONTAB,
});

// O Graphile trata SIGTERM e SIGINT: para de pegar jobs, sinaliza abortSignal e libera os dele.
await runner.promise.finally(() => db.fechar());
