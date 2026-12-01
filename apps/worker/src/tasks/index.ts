import type { TaskList } from 'graphile-worker';
import type { Db } from '@thrust/domain';

export type Dependencias = { db: Db };

/** Tasks do worker. Etapa 1: ping (smoke test) e a manutenção ainda sem efeito. */
export function criarTasks(_deps: Dependencias): TaskList {
  return {
    async ping(payload, helpers) {
      helpers.logger.info(`ping ${JSON.stringify(payload)}`);
    },
    async manutencao(_payload, helpers) {
      // Etapa 2: leases vencidas de Turns e Mensagens e reenfileiramento do que está parado.
      helpers.logger.debug('manutencao');
    },
  };
}

/** Agendador e manutenção a cada minuto. Remarketing e expurgo entram na etapa 6. */
export const CRONTAB = ['* * * * * manutencao'].join('\n');
