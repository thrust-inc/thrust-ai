// Aplica as migrations do Prisma e depois as do Graphile Worker.
// Usado localmente (npm run db:migrate) e no job PRE_DEPLOY do App Platform.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runMigrations } from 'graphile-worker';

const url = process.env.DATABASE_URL_DIRECT;
if (!url) throw new Error('DATABASE_URL_DIRECT não definida');

execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  stdio: 'inherit',
});
await runMigrations({ connectionString: url });
console.log('migrations do Graphile aplicadas');
