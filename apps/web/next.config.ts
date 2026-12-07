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
  transpilePackages: ['@thrust/domain', '@thrust/channel'],
  // O Prisma e o pg rodam no servidor como pacotes do Node. O Better Auth também: carregado
  // pelo Node, ele usa o scrypt nativo para o hash da senha, e não a versão em JavaScript.
  serverExternalPackages: ['pg', '@prisma/adapter-pg', '@prisma/client', 'better-auth', '@better-auth/utils'],
};

export default config;
