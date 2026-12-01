import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

const config: NextConfig = {
  output: 'standalone',
  // Monorepo: o rastreamento de arquivos parte da raiz, para levar packages/domain.
  outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  transpilePackages: ['@thrust/domain'],
  // O Prisma e o pg rodam no servidor como pacotes do Node.
  serverExternalPackages: ['pg', '@prisma/adapter-pg', '@prisma/client'],
};

export default config;
