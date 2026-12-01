# Staging no App Platform

O staging roda os três componentes da Fase 1 no cenário mínimo do orçamento (cerca de US$ 44 por mês): web, webhook e worker, mais o Postgres gerenciado de 1 GiB e um bucket no Spaces. O app spec está em [.do/app.staging.yaml](../.do/app.staging.yaml).

## Passo a passo

1. **Repositório.** Criar um repositório privado no GitHub e enviar a branch `main`. Na DigitalOcean, autorizar o app do GitHub a ler o repositório (Settings → GitHub).
2. **App spec.** Em `.do/app.staging.yaml`, trocar `GITHUB_OWNER` pelo dono do repositório.
3. **Criar o app.** O spec cria os três componentes, o job de migration e o Postgres 17 de 1 GiB (`thrust-staging-db`). Há dois caminhos:
   - **Terminal (recomendado):** instalar o `doctl` (`brew install doctl`), autenticar com um token de API (`doctl auth init`, token criado em API → Tokens), validar com `doctl apps spec validate .do/app.staging.yaml` e criar com `doctl apps create --spec .do/app.staging.yaml`.
   - **Console:** o console não importa o spec na criação. Criar o app apontando para o repositório, com qualquer componente, e depois, no app, abrir Settings → App Spec → Edit e colar o conteúdo de `.do/app.staging.yaml` (ou usar Upload File).
4. **Connection pools.** No banco, em Connection Pools, criar dois pools em modo **transaction**, ambos no banco `defaultdb`:

   | Pool | Tamanho | Usado por |
   | --- | --- | --- |
   | `web` | 3 | Componente web (`DATABASE_URL`) |
   | `webhook` | 3 | Componente webhook (`DATABASE_URL`) |

   Copiar a connection string de cada pool para o secret `DATABASE_URL` do componente correspondente. O worker e o job de migration usam a conexão direta (`${db.DATABASE_URL}`), porque o LISTEN do Graphile não funciona num pool em modo transaction.
5. **Spaces.** Criar o bucket `thrust-staging-midias` em `nyc3`, privado, e uma chave de acesso com escopo nesse bucket. Preencher `SPACES_KEY` e `SPACES_SECRET` no worker.
6. **Deploy.** O job `migrar` (PRE_DEPLOY) roda as migrations do Prisma e do Graphile antes de cada deploy. Se ele falhar, o deploy para.
7. **Smoke test.**
   - `GET https://<app>/api/health` e `GET https://<app>/webhook/health` respondem `{"ok":true,"banco":true}`.
   - Os logs do worker mostram a `manutencao` a cada minuto (nível debug) e nenhum erro de conexão.
   - Enfileirar um `ping` pelo console do banco e conferir nos logs do worker:

     ```sql
     SELECT graphile_worker.add_job('ping', '{"origem":"smoke"}'::json);
     ```

## Conexões do banco (A17)

O plano de 1 GiB tem um limite baixo de conexões. Medir em staging e registrar aqui antes de fechar a etapa 1.

```sql
SHOW max_connections;
SELECT setting::int AS reservadas FROM pg_settings WHERE name = 'superuser_reserved_connections';
SELECT usename, application_name, count(*) FROM pg_stat_activity GROUP BY 1, 2 ORDER BY 3 DESC;
```

Conta esperada, a confirmar com a medição:

| Componente | Conexões | Origem do número |
| --- | --- | --- |
| web | 3 | Tamanho do pool `web` no PgBouncer |
| webhook | 3 | Tamanho do pool `webhook` no PgBouncer |
| worker | 7 | `DB_POOL_MAX`: concorrência 5, mais o LISTEN e uma folga para o crontab. O Prisma e o Graphile dividem esse pool |
| job `migrar` | até 2 | Só durante o deploy |
| **Total** | **até 15** | |

Se o total medido não couber em `max_connections` menos as reservadas, reduzir primeiro os pools do web e do webhook. Se ainda não couber, assumir o banco de 2 GiB (decisão 11).

**Medição em staging:** _a preencher_ (`max_connections`, reservadas, pico observado por componente).
