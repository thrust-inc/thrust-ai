# Contexto de build: raiz do repositório (docker build -f apps/webhook/Dockerfile .)
# O Node 24 roda o TypeScript direto (type stripping), sem etapa de build.
FROM node:24-slim
ENV NODE_ENV=production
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
RUN npm ci --omit=dev --workspace @thrust/webhook --include-workspace-root=false && npm cache clean --force
COPY packages packages
COPY apps/webhook apps/webhook
RUN npx --workspace @thrust/domain prisma generate
ENV PORT=8080
EXPOSE 8080
USER node
WORKDIR /app/apps/webhook
CMD ["node", "src/index.ts"]
