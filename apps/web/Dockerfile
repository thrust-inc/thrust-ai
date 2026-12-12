# Contexto de build: raiz do repositório (docker build -f apps/web/Dockerfile .)
FROM node:24-slim AS build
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
RUN npm ci
COPY packages packages
COPY apps/web apps/web
RUN npm run build -w @thrust/web

FROM node:24-slim
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
