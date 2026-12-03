// Webhook: servidor HTTP mínimo que recebe a Meta. Usa o pool de conexões do banco.
import { serve } from '@hono/node-server';
import { criarDb, criarPool, verificarBanco } from '@thrust/domain';
import { criarApp } from './app.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL não definida');
const db = criarDb(criarPool(url, Number(process.env.DB_POOL_MAX ?? 5), process.env.DATABASE_CA_CERT));
const porta = Number(process.env.PORT ?? 8080);

const servidor = serve({ fetch: criarApp({ bancoOk: () => verificarBanco(db) }).fetch, port: porta }, (info) =>
  console.log(`webhook ouvindo na porta ${info.port}`),
);

for (const sinal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sinal, () => {
    servidor.close(() => void db.fechar().then(() => process.exit(0)));
  });
}
