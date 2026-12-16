# Thrust — módulo de atendimento

Agente de WhatsApp da Thrust (Fase 1). Planos em [docs/plan](docs/plan). O app roda no App Platform da DigitalOcean: veja [Produção](#produção) e [Preview de PR](#preview-de-pr).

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

## Produção

O app `thrust-production` tem dois specs:

- [.do/app.production.yaml](.do/app.production.yaml), no git: a estrutura do app, com as variáveis `SECRET` sem valor. Não deve ser aplicado direto: um `doctl apps update --spec` com os segredos sem valor pode apagá-los do app.
- `.do/app.production.local.yaml`, fora do git (`.do/*.local.yaml`): a mesma estrutura com os segredos. É o que se aplica.

Para mudar a produção, edite a cópia local (ou o console) e traga a mudança para o `app.production.yaml` no mesmo PR.

## Preview de PR

O workflow [.github/workflows/preview.yml](.github/workflows/preview.yml) mantém um preview ativo por vez, no app `thrust-preview` ([.do/app.preview.yaml](.do/app.preview.yaml)). Só o PR com a label `preview` ganha preview: posta na abertura (`gh pr create --label preview`) ou depois, no PR já aberto. PR sem a label não dispara nada. Tirar a label tem o mesmo efeito que fechar o PR.

O estado fica nas labels do PR:

- `preview:ativo`: o PR que tem o app. O PR com `preview`, quando não há outro ativo, recebe a label, e cada push nele refaz o deploy, mantendo o banco.
- `preview:fila`: os PRs com `preview` enquanto outro está ativo. Push neles não faz deploy.

Quando o PR ativo fecha, com merge ou não, ou perde a label `preview`, o app é apagado junto com o banco. O PR da fila de menor número passa a ativo e ganha um app novo, com banco novo: só o admin e as conversas fictícias. O comentário do PR traz a URL, ou os logs quando o deploy falha. Para refazer o deploy à mão, rode o workflow com o número do PR ativo (`gh workflow run preview.yml -f pr=<número>`).

O preview tem:

- banco de dev próprio, sem tocar no `thrust-db`; o pré-deploy aplica as migrações, cria o admin do painel e grava as conversas fictícias (`conversas:seed`): a Triagem em todos os estados, Conversas, visitas, qualificados e indicações, com os produtos fictícios de `packages/domain/test/catalogo`, no número do simulador e com telefones de DDD 00. Só entram no banco novo; nos deploys seguintes, o passo não faz nada;
- simulador ligado;
- o número de teste da BM, cujo webhook o workflow aponta para o preview a cada deploy;
- a lista de anúncios da conta da produção, só para leitura;
- mídia no bucket da produção, na pasta `preview/`;
- sem e-mail (os convites registram a falha) e sem eventos à Conversions API.

Configuração no GitHub:

- Secrets: `DIGITALOCEAN_ACCESS_TOKEN`, `META_APP_SECRET`, `PREVIEW_META_ACCESS_TOKEN` (system user com a WABA de teste e `ads_read` na conta de anúncios, sem a WABA da produção), `PREVIEW_META_VERIFY_TOKEN`, `PREVIEW_OPENAI_API_KEY` (projeto da OpenAI separado do da produção), `PREVIEW_SPACES_KEY`, `PREVIEW_SPACES_SECRET`, `PREVIEW_BETTER_AUTH_SECRET`, `PREVIEW_ADMIN_EMAIL`, `PREVIEW_ADMIN_NOME`, `PREVIEW_ADMIN_SENHA`.
- Variáveis: `PREVIEW_META_WABA_ID`, `PREVIEW_META_PHONE_NUMBER_ID`, `PREVIEW_META_AD_ACCOUNT_ID`.
- Labels: `preview`, `preview:ativo` e `preview:fila`.
