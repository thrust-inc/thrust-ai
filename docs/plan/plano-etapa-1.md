# Etapa 1 — Fundação

Detalhamento da etapa 1 do [plano de desenvolvimento](plano-desenvolvimento-fase-1.md#etapa-1--fundação). A etapa entrega a base das seguintes: monorepo, schema das 32 tabelas, fila do Graphile Worker com `add_job` transacional e staging no App Platform.

**Pronta quando:** os três apps sobem em staging com o schema completo, e os testes de aceite da etapa passam, entre eles o de que um job enfileirado dentro de uma transação só existe depois do commit.

## Escolhas

| Tema | Escolha |
| --- | --- |
| Gerenciador de pacotes | npm workspaces |
| Banco local | Postgres 17 em Docker Compose, mesma versão do gerenciado da DigitalOcean, com os bancos `thrust` e `thrust_test` |
| Staging | App spec e passo a passo no repositório. O repositório no GitHub e os recursos na DigitalOcean são criados pelo console ou pelo `doctl` |
| Runtime | Node 24 LTS, TypeScript estrito com `erasableSyntaxOnly` e imports com `.ts` |
| Testes | `node:test` e `node:assert`, com type stripping nativo. `tsx` só se algum pacote não funcionar |
| ORM | Prisma 7 (`prisma.config.ts`, driver adapter `@prisma/adapter-pg`, generator `prisma-client`) |
| Lint | ESLint flat config e Prettier |
| Webhook | Hono em `@hono/node-server` |
| Web | Next.js, `output: 'standalone'` |
| Build | Um Dockerfile por app, com contexto na raiz do repositório. Worker e webhook rodam o TypeScript direto no Node, sem etapa de build. O web usa a saída `standalone` do Next |

## Ordem

1. Esqueleto mínimo para os testes rodarem: workspaces, tsconfig, docker compose e scripts.
2. Testes de aceite da etapa, todos falhando (lista abaixo).
3. Implementação até eles passarem, item a item, cada um com teste unitário antes. O relógio é injetado no DOMAIN desde já.
4. Staging e pedidos externos.

## Testes de aceite

Os testes que usam banco ficam em `packages/domain/test/integration/`, rodam contra o banco `thrust_test` com `--test-concurrency=1`. O de limpeza é unitário e fica em `packages/domain/test/unit/`.

| Teste | Como |
| --- | --- |
| A migration aplica do zero num banco vazio | Banco recriado, `prisma migrate deploy` e migrations do Graphile sem erro. As 32 tabelas, os 5 índices parciais e o schema `graphile_worker` existem |
| Os índices únicos recusam duplicatas | 2 Turns `pendente` ou 2 `rodando` na mesma conversa, 2 Mensagens `enviando` na mesma conversa, 2 Visitas `agendada` para o mesmo lead e produto (A5), Qualificacoes repetida, `waMessageId` repetido, 2 personas padrão no mesmo produto, política ou categoria repetida no mesmo produto. Anúncio ou qualificação com persona de outro produto esperam erro de FK. Os outros casos esperam erro de violação de unicidade |
| `add_job` só cria job no commit | Dentro de uma transação desfeita, o job não existe. Dentro de uma confirmada, existe. Durante a transação aberta, outra conexão não enxerga o job |
| Dois workers nunca pegam o mesmo item | Duas conexões chamam `pegarTurnPendente` e `pegarMensagemPendente` ao mesmo tempo. Só uma pega cada item |
| Consulta com escopo sem `ctx` lança erro | A extensão do Prisma Client recusa consulta às tabelas com escopo (Leads, Conversas, Mensagens, Visitas, Qualificacoes, ResultadosVisita, AcessosLead) feita sem `ctx` |
| A limpeza remove CPF e cartão | CPF e número de cartão, com e sem pontuação, viram marcador. O resto do texto fica igual. Números parecidos que não são CPF nem cartão (telefone, valor) não mudam |
| A auditoria só insere em Eventos | O módulo de auditoria expõe só `registrar`. Uma tentativa de UPDATE ou DELETE em Eventos falha |

## Desenvolvimento

### Monorepo

- `package.json` raiz com workspaces `apps/*` e `packages/*`. Scripts: `db:up`, `db:migrate`, `lint`, `typecheck`, `test:unit`, `test:integration`, `test`, `build`.
- `tsconfig.base.json` estrito. Os pacotes `@thrust/domain`, `@thrust/agent` e `@thrust/channel` exportam o TS de `src/`. O web usa `transpilePackages`.
- `agent` e `channel` nascem só com `index.ts` e um teste trivial. O conteúdo é das etapas 2 e 3.
- O `domain` tem `prisma` como dependência de runtime, porque o job PRE_DEPLOY roda `prisma migrate deploy` na imagem do worker.
- `.env.example` com `DATABASE_URL` (pool), `DATABASE_URL_DIRECT` (worker e migrations), `DATABASE_URL_TEST`, `DB_POOL_MAX`, `WORKER_CONCURRENCY` e as variáveis do Spaces.

### Lint de fronteira

- `no-restricted-imports` para `@prisma/*`, `pg` e o client gerado em `apps/web`, como pede o plano. A mesma regra vale em `apps/webhook` e `apps/worker`, porque o DOMAIN é o único caminho de escrita.
- O `domain` não exporta o client do Prisma. Ele exporta funções de serviço e o módulo de fila.

### Schema Prisma

Em `packages/domain/prisma/schema.prisma`, conforme [schema-fase-1.md](schema-fase-1.md).

- Models em PascalCase plural, campos em camelCase sem `@map`, enums em snake_case. `createdAt` e `updatedAt` em todas as tabelas, `createdBy` e `updatedBy` opcionais no catálogo.
- Campos de A4 a A8 e A16, e Notificacoes como aviso no painel (`vistaEm`, `vistaPor`).
- Únicos e índices normais pelo Prisma. FK composta de NotasProduto para Tipologias, e de AnunciosMeta e Qualificacoes para PerfisComprador, para a persona ser sempre do mesmo produto (A20, A23).
- Os 5 índices únicos parciais ficam no próprio schema, com `@@unique(..., where: { ... })` e a preview feature `partialIndexes` (Prisma 7.4 ou mais novo): Turns `pendente`, Turns `rodando`, Mensagens `enviando`, Visitas `agendada` em (leadId, produtoId), PerfisComprador `padrao` em produtoId. Assim o Prisma os conhece e não gera `DROP INDEX` nas próximas migrations.
- Migration inicial gerada pelo Prisma, com só o trigger de Eventos acrescentado em SQL. Identificadores entre aspas.
- Trigger em Eventos que recusa UPDATE e DELETE.
- Client gerado dentro do `domain`, em `src/generated`.

### Fila e banco

Em `packages/domain/src/`, nos módulos `base/`, `fila/`, `auditoria/` e `limpeza/` (convenção no [README](../../README.md#módulos-do-domain)).

- Um `pg.Pool` por processo, compartilhado pelo Prisma e, no worker, pelo Graphile, para o número de conexões ser previsível (A17).
- `enfileirar(tx, task, payload, { runAt, priority, jobKey, jobKeyMode })` chama `graphile_worker.add_job` dentro da transação recebida. Prioridade 0 para o caminho do lead e 10 para o segundo plano.
- `pegarTurnPendente` e `pegarMensagemPendente` com `FOR UPDATE SKIP LOCKED`. Antes, numa transação curta, travam a linha da conversa (`FOR UPDATE`), para dois workers não pegarem itens diferentes da mesma conversa fora de ordem. O Turn só é pego se não houver outro rodando na conversa, e grava `lockedBy`, `lockedUntil` (agora + 90 s) e `startedAt`. A mensagem é a pendente mais antiga, se não houver outra `enviando`, com `lockedUntil` de agora + 60 s.
- Relógio injetado: as funções recebem o "agora" de um `relogio` do contexto, nunca de `new Date()` ou `now()` direto.
- Extensão do Prisma Client: `db.cliente()` sem ctx recusa as tabelas com escopo; `db.cliente(ctx)` aceita um ctx de usuário (`{ userId, tenantId, permissoes }`) ou interno (`CTX_SISTEMA`, `CTX_AGENTE`), para o worker e o agente deixarem a escolha explícita. O filtro por AcessosLead entra com o painel.
- Limpeza de CPF e cartão como função pura do DOMAIN.
- Módulo de auditoria com uma só função, `registrar`, que insere em Eventos.
- `db:migrate` (script `packages/domain/scripts/migrar.ts`) roda `prisma migrate deploy` e depois as migrations do Graphile, carregando o `.env` quando ele existe.

### Apps

- **worker:** `run()` do Graphile com o pool de conexão direta, concorrência 5, crontab com `manutencao` a cada minuto (sem efeito nesta etapa, só log), task `ping` para o smoke test, `abortSignal` respeitado e desligamento limpo em SIGTERM.
- **webhook:** `GET /health`, que faz `SELECT 1` por uma função do domain. Assinatura e EventosEntrada são da etapa 2.
- **web:** página inicial e `GET /api/health` pelo domain.

### Staging

- `.do/app.staging.yaml`: componentes `web` (service), `webhook` (service, 512 MiB) e `worker` (worker), job `PRE_DEPLOY` com `npm run db:migrate`, Postgres gerenciado de 1 GiB com connection pool em modo transaction para web e webhook e conexão direta para o worker e a migration. Segredos como `type: SECRET`.
- [docs/staging.md](../staging.md): passo a passo para criar o repositório privado no GitHub, o Postgres e o pool, o bucket no Spaces e o app pelo spec.
- **A17:** o mesmo documento registra a medição: `SHOW max_connections`, conexões reservadas e a conta por componente (pools do web e do webhook no PgBouncer; worker = concorrência + LISTEN + manutenção). Os limites por componente ficam em variáveis de ambiente. Se não couber em 1 GiB, registrar a troca para 2 GiB (decisão 11).

### Pedidos externos (C1, C2, B9, C7, C11)

- Rascunho, em [pedidos-etapa-1.md](pedidos-etapa-1.md), das duas mensagens: ao grupo, com a lista de [chaves e acessos](plano-desenvolvimento-fase-1.md#chaves-e-acessos-a-pedir-ao-grupo) para staging e produção, e ao time negocial, com as decisões e os dados que faltam do Torre Bela Vista, e o formato da ficha dos próximos produtos. A ficha do produto real (C10) já chegou. Os textos dos templates e dos avisos fixos (C3, A16) ficaram com o desenvolvimento, em [textos-fixos.md](../textos-fixos.md).

## Verificação

1. `npm run db:up` e `npm run db:migrate` aplicam o schema no banco local.
2. `npm run lint`, `npm run typecheck` e `npm test` passam. Um `import '@prisma/client'` em `apps/web` faz o lint falhar.
3. Os três apps sobem localmente. `/health` do webhook e `/api/health` do web respondem 200, e o worker registra a `manutencao` a cada minuto.
4. `docker build` dos três Dockerfiles funciona.
5. Smoke test em staging: deploy dos três componentes, migrations aplicadas pelo PRE_DEPLOY, health checks respondendo, job `ping` executado pelo worker e a medição de conexões (A17) registrada.
