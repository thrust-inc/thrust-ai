// Aplica as migrations do Prisma e depois as do Graphile Worker.
// Usado localmente (npm run db:migrate) e no job PRE_DEPLOY do App Platform.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runMigrations } from 'graphile-worker';
import { criarPool } from '../src/base/db.ts';

const url = process.env.DATABASE_URL_DIRECT;
if (!url) throw new Error('DATABASE_URL_DIRECT não definida');

execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  stdio: 'inherit',
});
// O Prisma aceita a CA da DO com sslmode=require; o pg precisa dela (DATABASE_CA_CERT).
const pool = criarPool(url, 2, process.env.DATABASE_CA_CERT);
try {
  await runMigrations({ pgPool: pool });
} finally {
  await pool.end();
}
console.log('migrations do Graphile aplicadas');
