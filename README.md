# Thrust — módulo de atendimento

Agente de WhatsApp da Thrust (Fase 1). Planos em [docs/plan](docs/plan), staging em [docs/staging.md](docs/staging.md).

## Estrutura

```
apps/
  web/        Next.js: painel (DASH e CHAT), API do painel e simulador
  webhook/    servidor HTTP mínimo que recebe a Meta
  worker/     Graphile Worker: tasks e crontab
packages/
  domain/     DOMAIN: serviços, fila, Prisma (único caminho de escrita)
  agent/      runtime do agente
  channel/    interface de canal e adaptadores
  email/      adaptadores de e-mail: Resend e o simulador dos testes
```

### Módulos do domain

O `src/` do `domain` se divide por módulo de negócio:

```
packages/domain/src/
  index.ts      API pública: só reexporta os módulos
  base/         infraestrutura comum: db, ctx, relógio, saúde
  fila/         enfileirar e pegar Turns e mensagens pendentes
  auditoria/    registro em Eventos
  limpeza/      remoção de CPF e cartão
  generated/    client do Prisma (gerado, fora do git)
```

- Cada módulo tem um `index.ts` com o que é público. O resto é interno.
- Um módulo só importa outro pelo `index.ts` dele. O `base/` não importa nenhum módulo. O lint aplica as duas regras.
- Um módulo novo (leads, conversas, visitas, produtos…) ganha pasta quando entra o primeiro código dele, e uma linha no `src/index.ts`.
- Os testes espelham as pastas do `src/`, como `test/integration/fila/disputa.test.ts`. Os que testam o schema e as migrations ficam em `test/integration/migrations/`, e os utilitários de banco e fixtures ficam na raiz de `test/integration/`.

## Rodar local

Requisitos: Node 24 e Docker.

```sh
cp .env.example .env
npm install            # também gera o client do Prisma
npm run db:up          # Postgres 17 na porta 54329, banco thrust
npm run db:migrate     # migrations do Prisma e do Graphile
npm run dev -w @thrust/worker
npm run dev -w @thrust/webhook   # http://localhost:8080/health
npm run dev -w @thrust/web       # http://localhost:3000/api/health
```

## Testes

`node:test` com o TypeScript rodando direto no Node (type stripping). Em cada pacote, os testes ficam fora do `src/`: `test/unit/` para os que não usam banco e rodam em paralelo, e `test/integration/` para os que usam o banco `thrust_test`, criado se faltar e recriado a cada arquivo e rodando um arquivo por vez.

```sh
npm run test:unit
npm run test:integration   # precisa do Postgres no ar
npm test                   # os dois
npm run test:e2e           # painel no navegador; precisa do Postgres e de `npx playwright install chromium`
npm run lint && npm run typecheck
```
