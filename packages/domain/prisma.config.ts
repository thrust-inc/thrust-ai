import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  // O preview aplica uma cópia ajustada das migrations (PRISMA_MIGRATIONS_DIR): o banco de dev não
  // aceita o CREATE SCHEMA da migration inicial (.do/app.preview.yaml). Fora dele, a pasta do repositório.
  migrations: { path: process.env.PRISMA_MIGRATIONS_DIR || 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL_DIRECT ?? '' },
});
