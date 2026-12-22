import { fileURLToPath } from 'node:url';
import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
// O .env fica na raiz do monorepo. O Next já carregou o da pasta do app e guardou em cache,
// então o forceReload é necessário. Variáveis já definidas (App Platform) não são sobrescritas.
loadEnvConfig(raiz, process.env.NODE_ENV !== 'production', undefined, true);

const config: NextConfig = {
  output: 'standalone',
  // Monorepo: o rastreamento de arquivos parte da raiz, para levar packages/domain.
  outputFileTracingRoot: raiz,
  // Os modelos de atendimento são lidos do disco em tempo de execução (lib/modelos.ts): o
  // rastreamento não os vê, então entram por aqui.
  outputFileTracingIncludes: { '/**': ['../../packages/domain/modelos/*.json'] },
  transpilePackages: ['@thrust/domain', '@thrust/channel', '@thrust/storage'],
  // O Prisma e o pg rodam no servidor como pacotes do Node. O Better Auth também: carregado
  // pelo Node, ele usa o scrypt nativo para o hash da senha, e não a versão em JavaScript.
  serverExternalPackages: ['pg', '@prisma/adapter-pg', '@prisma/client', 'better-auth', '@better-auth/utils'],
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // O painel não é embutido em outra página.
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        // A página do convite não diz a ninguém de onde o visitante veio e não fica em cache.
        source: '/convite',
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};

export default config;
