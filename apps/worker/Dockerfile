# Contexto de build: raiz do repositório (docker build -f apps/worker/Dockerfile .)
# O Node 24 roda o TypeScript direto (type stripping), sem etapa de build.
FROM node:24-slim
ENV NODE_ENV=production
# O schema engine do Prisma (migrate deploy, no job migrar) precisa do OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY apps/webhook/package.json apps/webhook/
COPY apps/worker/package.json apps/worker/
COPY packages/domain/package.json packages/domain/
COPY packages/agent/package.json packages/agent/
COPY packages/channel/package.json packages/channel/
COPY packages/email/package.json packages/email/
COPY packages/storage/package.json packages/storage/
# O postinstall do domain roda prisma generate e precisa do schema.
COPY packages/domain/prisma packages/domain/prisma
COPY packages/domain/prisma.config.ts packages/domain/
RUN npm ci --omit=dev --workspace @thrust/worker --include-workspace-root=false && npm cache clean --force
COPY packages packages
COPY apps/worker apps/worker
RUN npx --workspace @thrust/domain prisma generate
USER node
WORKDIR /app/apps/worker
CMD ["node", "src/index.ts"]
