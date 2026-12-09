// Webhook: servidor HTTP mínimo que recebe a Meta e, enquanto for o canal provisório, o Zapichat. Usa o pool de conexões do banco.
import { serve } from '@hono/node-server';
import { criarDb, criarPool, registrarEventoEntrada, relogioDoSistema, verificarBanco } from '@thrust/domain';
import { criarApp } from './app.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL não definida');
const db = criarDb(criarPool(url, Number(process.env.DB_POOL_MAX ?? 5), process.env.DATABASE_CA_CERT));
const porta = Number(process.env.PORT ?? 8080);

const app = criarApp({
  bancoOk: () => verificarBanco(db),
  appSecret: process.env.META_APP_SECRET ?? '',
  verifyToken: process.env.META_VERIFY_TOKEN ?? '',
  segredoZapichat: process.env.ZAPICHAT_WEBHOOK_SECRET ?? '',
  agora: () => relogioDoSistema.agora(),
  registrarEvento: async (payload) => {
    await registrarEventoEntrada(db, payload, relogioDoSistema);
  },
});

const servidor = serve({ fetch: app.fetch, port: porta }, (info) =>
  console.log(`webhook ouvindo na porta ${info.port}`),
);

for (const sinal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(sinal, () => {
    servidor.close(() => void db.fechar().then(() => process.exit(0)));
  });
}
