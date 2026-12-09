# Staging no App Platform

O staging roda os três componentes da Fase 1 no cenário mínimo do orçamento (cerca de US$ 44 por mês): web, webhook e worker, mais o Postgres gerenciado de 1 GiB (`thrust-staging-db`) e um bucket no Spaces. O app spec está em [.do/app.staging.yaml](../.do/app.staging.yaml).

## Passo a passo

O spec não cria o banco nem o bucket. O bloco `databases` com `production: true` só liga o app a um cluster gerenciado que já existe com o nome de `cluster_name`. Com isso, o app recebe `${db.DATABASE_URL}` e entra nas fontes confiáveis do banco. Por isso, banco, pools e bucket vêm antes do app. O `doctl apps spec validate` confere só a sintaxe e não acusa a falta do cluster.

Não criar o app pelo console a partir do repositório. Sem o spec, ele detecta um app Node com buildpack na raiz do monorepo, sem comando de start, e cria um banco dev no lugar do gerenciado.

## Passo a passo

Os comandos usam o `doctl` (`brew install doctl`), autenticado com um token de API com escrita (`doctl auth init`, token criado em API → Tokens).

1. **Repositório.** O app `digitalocean` do GitHub precisa estar instalado na organização `thrust-inc` com acesso ao repositório `thrust-ai`. Não há tela para isso nas configurações da DigitalOcean: a instalação acontece no fluxo de criação de app do console (Create → App Platform → GitHub), e o acesso se gerencia no GitHub, em Settings → GitHub Apps da organização. Para conferir pelo terminal: `gh api /orgs/thrust-inc/installations`.
2. **Banco.** Criar o Postgres 17 de 1 GiB e esperar o status `online`:

   ```sh
   doctl databases create thrust-staging-db --engine pg --version 17 \
     --region nyc1 --size db-s-1vcpu-1gb --num-nodes 1 --wait
   ```

3. **Connection pools.** Criar dois pools em modo **transaction**, ambos no banco `defaultdb`:

   | Pool | Tamanho | Usado por |
   | --- | --- | --- |
   | `web` | 3 | Componente web (`DATABASE_URL`) |
   | `webhook` | 3 | Componente webhook (`DATABASE_URL`) |

   ```sh
   DB_ID=$(doctl databases list --format ID,Name --no-header | awk '$2=="thrust-staging-db"{print $1}')
   doctl databases pool create $DB_ID web --db defaultdb --mode transaction --size 3 --user doadmin
   doctl databases pool create $DB_ID webhook --db defaultdb --mode transaction --size 3 --user doadmin
   doctl databases pool get $DB_ID web -o json      # connection.uri
   doctl databases pool get $DB_ID webhook -o json
   ```

   O worker e o job de migration usam a conexão direta (`${db.DATABASE_URL}`), porque o LISTEN do Graphile não funciona num pool em modo transaction.

   **TLS.** O banco usa um certificado assinado por uma CA da própria DO. O `pg` trata `sslmode=require` como `verify-full`, então, com a URL como a DO entrega, a conexão falha com `SELF_SIGNED_CERT_IN_CHAIN`. Por isso, todos os componentes recebem `DATABASE_CA_CERT` (`${db.CA_CERT}`) e o `criarPool` verifica o certificado com essa CA. O Prisma (`migrate deploy`) aceita a URL sem a CA.
4. **Spaces.** Criar o bucket `thrust-staging-midias` em `nyc3`, privado, e uma chave de acesso com escopo nesse bucket.
5. **Secrets.** Copiar o spec para `.do/app.staging.local.yaml`, que fica fora do git, e preencher o `value` de cada secret:
   - `DATABASE_URL` do web: `connection.uri` do pool `web`.
   - `DATABASE_URL` do webhook: `connection.uri` do pool `webhook`.
   - `SPACES_KEY` e `SPACES_SECRET` do worker: a chave do passo 4. Sem as duas, o worker sobe com a leitura de mídia desligada, e o lead que manda áudio ou imagem recebe o aviso de que o arquivo não abriu. Com só uma, ele não sobe.
   - `OPENAI_MODEL_VISAO` e `OPENAI_MODEL_TRANSCRICAO` do worker: já vêm no spec, com `gpt-6-luna` e `gpt-transcribe`. O modelo de conversa descreve imagem, mas não recebe áudio, então a transcrição usa um modelo próprio.
   - `META_APP_SECRET` e `META_VERIFY_TOKEN` do webhook: o app secret do app da Meta e o verify token cadastrado com a URL de callback. Sem o app secret, o webhook recusa todo evento com 401.
   - `META_ACCESS_TOKEN` do worker: o token de acesso do system user, com as permissões `whatsapp_business_messaging` (envio) e `whatsapp_business_management` (listagem dos templates, que o worker sincroniza com a tabela Templates). `META_PHONE_NUMBER_ID` e `META_WABA_ID` não são segredos e vão como valor comum. Com as três vazias, o worker atende só o simulador; com só algumas, ele não sobe.
   - Canal provisório, só enquanto o número sair pelo Zapichat ([Canal provisório: Zapichat](#canal-provisório-zapichat)): `ZAPICHAT_API_KEY` do worker e `ZAPICHAT_WEBHOOK_SECRET` do webhook. `ZAPICHAT_CHANNEL_ID` e `ZAPICHAT_BASE_URL` não são segredos e vão como valor comum. Com as três do worker preenchidas, `META_ACCESS_TOKEN` fica vazia: com as duas credenciais, o worker não sobe.
   - `RESEND_API_KEY` do worker: a chave do Resend, do passo 13. `EMAIL_REMETENTE` não é segredo e vai como valor comum, e `PAINEL_URL` já vem no spec com `${APP_URL}`. Sem a chave, o worker sobe com o e-mail desligado, e cada convite fica com a falha de envio registrada. Com a chave e sem o remetente, ele não sobe.
   - `BETTER_AUTH_SECRET` do web: o segredo que assina o cookie da sessão do painel, gerado com `openssl rand -base64 32`. Trocar esse valor encerra todas as sessões.

   O App Platform criptografa os secrets na criação. Depois, eles só aparecem cifrados no spec do app.
6. **Criar o app.** Validar e criar a partir da cópia local:

   ```sh
   doctl apps spec validate .do/app.staging.local.yaml
   doctl apps create --spec .do/app.staging.local.yaml
   ```

   Para mudanças posteriores, partir do spec atual do app (`doctl apps spec get <app-id>`), que traz os secrets já cifrados (`EV[...]`), e aplicar com `doctl apps update <app-id> --spec ...`. Não reenviar o `.do/app.staging.yaml` do repositório, que não tem os valores dos secrets.
7. **Deploy.** O deploy é manual: os quatro componentes estão com `deploy_on_push: false`, então um push no `main` não publica nada. Para publicar o `main` como ele está:

   ```sh
   doctl apps list --format ID,Spec.Name          # o <app-id> do thrust-staging
   doctl apps create-deployment <app-id> --wait
   ```

   O mesmo se faz no console do app, em Actions → Deploy. O job `migrar` (PRE_DEPLOY) roda as migrations do Prisma e do Graphile antes de cada deploy. Se ele falhar, o deploy para.

   O `deploy_on_push` do arquivo do repositório só vale na criação do app. Num app que já existe, ligar ou desligar o deploy automático é uma mudança de spec, feita como no passo 6 ou no console, em Settings de cada componente. Aplicar um spec novo também publica o app.
8. **Fontes confiáveis.** No banco, em Settings → Trusted Sources, deixar só o app `thrust-staging` e, se for preciso acessar o banco de fora, o IP de quem acessa. Um IP fora da lista não conecta, nem pelo `doctl` nem pelo `psql`.
9. **Smoke test.**
   - `GET https://<app>/api/health` e `GET https://<app>/webhook/health` respondem `{"ok":true,"banco":true}`.
   - Os logs do worker mostram a `manutencao` a cada minuto (nível debug) e nenhum erro de conexão.
   - Enfileirar um `ping` pelo console do banco e conferir nos logs do worker:

     ```sql
     SELECT graphile_worker.add_job('ping', '{"origem":"smoke"}'::json);
     ```

   - Canal real: com as variáveis da Meta preenchidas, o log do worker mostra `canal real: número <phone number ID>` na subida, e o número aparece em WaAccounts. A URL de callback a cadastrar no app da Meta é `https://<app>/webhook`, com o campo `messages`. O número do staging não é o de produção, mas fica na mesma WABA: só telefones da equipe conversam com ele.

10. **Produtos.** Os produtos entram pelo script de import (C7), que lê os arquivos de `packages/domain/catalogo` e pode rodar de novo sem duplicar nada. Depois do deploy, no console do componente `worker`:

    ```sh
    cd /app && npm run catalogo:importar -w @thrust/domain
    ```

    O deploy não roda o import: o job `migrar` (PRE_DEPLOY) só aplica as migrations. Rode de novo sempre que um arquivo do catálogo mudar.

    Sem argumentos, o script importa todos os arquivos da pasta: hoje, o Torre Bela Vista e o Joy Lapa, os dois `ativo`. Os produtos fictícios ficam em `packages/domain/test/catalogo` e não entram. O script lê e confere todos os arquivos antes de gravar, mostra os avisos e o que falta em cada produto, e recusa gravar como `ativo` um produto incompleto (A24). Para importar só alguns, passe os caminhos dos arquivos, relativos a `packages/domain`, depois de `--`:

    ```sh
    cd /app && npm run catalogo:importar -w @thrust/domain -- catalogo/joy-lapa.json
    ```

    Um produto ativo passa a ser oferecido por `buscarProdutos` a leads de outros produtos.

11. **Usuário das evals.** O runner das evals grava os resultados no banco do staging com um usuário próprio, `evals`, para a credencial na máquina de quem desenvolve não alcançar os dados de lead. Criar uma vez no painel do banco, em Users & Databases, com o nome `evals`. As permissões vêm da migration `evals_permissoes`, que só concede SELECT, INSERT e UPDATE em ExecucoesEval e ResultadosEval quando o usuário existe. Se o usuário for criado depois dessa migration já ter rodado, conceder à mão, conectado como `doadmin`:

    ```sql
    GRANT USAGE ON SCHEMA public TO evals;
    GRANT SELECT, INSERT, UPDATE ON "ExecucoesEval", "ResultadosEval" TO evals;
    ```

    A connection string do `evals` vai no `.env` local de quem roda as evals, em `EVALS_RESULTADOS_URL` ([README das evals](../packages/evals/README.md)), nunca no App Platform.

12. **Login do painel.** O web precisa de `BETTER_AUTH_SECRET` (passo 5) e de `BETTER_AUTH_URL`, que o spec preenche com `${APP_URL}`, a URL pública do app. Sem as duas, nenhuma página do painel abre, e o `/api/health` continua respondendo. Conferir no console do componente `web` que `BETTER_AUTH_URL` começa com `https://` e é o endereço que as pessoas usam: é ela que define a origem aceita no login e o `Secure` do cookie. Com um domínio próprio, trocar `${APP_URL}` pelo endereço novo.

    O primeiro admin entra por seed, e os demais por convite (passo 13). Depois do deploy, no console do componente `worker`, com a senha digitada ali e nunca gravada no spec:

    ```sh
    cd /app && ADMIN_EMAIL=... ADMIN_NOME='...' ADMIN_SENHA='...' npm run acesso:seed -w @thrust/domain
    ```

    O script cria o tenant `Thrust`, o papel `admin_thrust` e o admin. A senha precisa de pelo menos 12 caracteres. Rodar de novo não troca a senha de quem já existe. Para trocar a senha de alguém, o que também encerra as sessões dessa pessoa:

    ```sh
    cd /app && USUARIO_EMAIL=... NOVA_SENHA='...' npm run acesso:senha -w @thrust/domain
    ```

    Conferir depois do primeiro login:
    - No navegador, o cookie `__Secure-thrust.session_token` aparece com HttpOnly, Secure e SameSite=Lax.
    - `SELECT ip FROM "Sessoes" ORDER BY "createdAt" DESC LIMIT 1` mostra o IP público de quem entrou. O limite de 5 tentativas de login em 15 min é por IP, lido do header `do-connecting-ip`. Se a coluna vier vazia, todos dividem um contador só, e 5 tentativas de qualquer pessoa travam o login de todos.
    - Os logs do web não trazem o aviso `Rate limiting could not determine a client IP`.
    - Para destravar um IP antes dos 15 min: `DELETE FROM "LimitesTaxa" WHERE chave LIKE '<ip>|%'`.

13. **E-mail dos convites.** As pessoas entram no painel por convite: quem gere usuários informa o e-mail, e o worker manda o link pelo [Resend](https://resend.com). Sem essa configuração o painel funciona, mas nenhum convite chega.
    - No Resend, adicionar um domínio de envio, de preferência um subdomínio só para isso (por exemplo `mail.<domínio>`), e criar no DNS os registros que o painel do Resend mostra, de SPF e DKIM. Com um registro DMARC no domínio, a entrega melhora. O domínio precisa aparecer como verificado antes do primeiro envio.
    - Nas configurações do domínio no Resend, deixar desligados o rastreamento de cliques e o de aberturas, que é como eles vêm. O rastreamento de cliques troca o link do e-mail por um endereço do Resend, e o link do convite precisa chegar como saiu: o token está no fragmento (`#`).
    - Criar uma chave de API com permissão só de envio e gravá-la em `RESEND_API_KEY` do worker (passo 5). Em `EMAIL_REMETENTE`, o remetente nesse domínio, no formato `Thrust <convites@mail.<domínio>>`.
    - `PAINEL_URL` do worker vem no spec com `${APP_URL}`. É dela que sai o link do convite, então tem de ser o endereço https que as pessoas usam, o mesmo de `BETTER_AUTH_URL`. Com um domínio próprio, trocar as duas.
    - Na subida, o log do worker mostra `e-mail: Resend, links para https://...`. Sem a chave, mostra `e-mail desligado: Resend não configurado`. O simulador de e-mail (`EMAIL_SIMULADO`) é só do desenvolvimento: o worker não sobe com ele em produção.
    - Teste: no painel, em Usuários, convidar um e-mail da equipe. O convite aparece como "Enviado", o e-mail chega com o link para `https://<app>/convite#...`, sem passar por endereço de rastreamento, e o link abre a página de concluir cadastro. Depois de criada a senha, o mesmo link deixa de valer.
    - As rotas públicas do convite têm limite por IP (30 consultas e 10 aceites a cada 15 min). Para destravar um IP: `DELETE FROM "LimitesTaxa" WHERE chave LIKE 'convite:%:<ip>'`.

## Canal provisório: Zapichat

Enquanto a Thrust não tem credenciais próprias na Meta, o número do staging entra e sai pelo Zapichat (guia de integração da API para parceiros, versão 1.16). O que muda no código está no [plano](plan/plano-desenvolvimento-fase-1.md#canal-provisório-zapichat). Aqui fica a ativação, feita uma vez, com a chave de API (`zpk_…`).

```sh
export ZAPICHAT_BASE_URL=https://hdtgavgpteyaqvsfxowk.supabase.co/functions/v1/public-api
export ZAPICHAT_API_KEY=zpk_test_...
```

1. **Criar o canal**, no modo padrão (`partner_api`: a conversa fica só no nosso banco, e a equipe atende pelo CHAT do painel).

   ```sh
   curl -sS -X POST "$ZAPICHAT_BASE_URL/v1/channels" \
     -H "Authorization: Bearer $ZAPICHAT_API_KEY" -H "Content-Type: application/json" \
     -d '{"name":"Thrust staging","external_ref":"staging"}'
   ```

   Guardar o `channel_id` (é o `ZAPICHAT_CHANNEL_ID`) e o `onboarding_url`. Um 404 aqui é chave sem o escopo `channels:manage`: o Zapichat responde 404, e não 403, a quem não tem o escopo da rota.

2. **Registrar o webhook**, antes de o link de ativação ser aberto. Evento que chega sem webhook registrado fica parado e não é reenviado sozinho.

   ```sh
   curl -sS -X POST "$ZAPICHAT_BASE_URL/v1/channels/$ZAPICHAT_CHANNEL_ID/webhook" \
     -H "Authorization: Bearer $ZAPICHAT_API_KEY" -H "Content-Type: application/json" \
     -d '{"url":"https://<app>/webhook/zapichat","events":[]}'
   ```

   O `secret` da resposta (`whsec_…`) aparece uma única vez: é o `ZAPICHAT_WEBHOOK_SECRET`. Registrar de novo troca o segredo.

3. **Configurar o app.** Preencher `ZAPICHAT_WEBHOOK_SECRET` no webhook e `ZAPICHAT_API_KEY`, `ZAPICHAT_CHANNEL_ID` e `ZAPICHAT_BASE_URL` no worker, esvaziar `META_ACCESS_TOKEN` e publicar. `META_PHONE_NUMBER_ID` e `META_WABA_ID` continuam como estão. O log do worker passa a mostrar `canal real: número <phone number ID>, pelo Zapichat (canal <channel_id>)`.

4. **Ativar o número.** Quem administra o número na Meta abre o `onboarding_url` e escolhe o número do staging. O link vale 60 minutos e uma ativação; se vencer, criar outro canal e repetir os passos 1 a 3. A ativação é bloqueada se o número já estiver ligado a outra organização do Zapichat.

5. **Conferir.**

   ```sh
   curl -sS "$ZAPICHAT_BASE_URL/v1/channels/$ZAPICHAT_CHANNEL_ID" -H "Authorization: Bearer $ZAPICHAT_API_KEY"
   ```

   O `status` tem de ser `connected`, e o `phone_number_id`, igual ao `META_PHONE_NUMBER_ID`. Se for outro, a mensagem chega e é recusada, porque o número não está em WaAccounts.

6. **Aceite**, só com telefones da equipe: texto, áudio, mídia do produto, template fora da janela e os status de entrega no CHAT.

Evento que se perdeu (webhook fora do ar por mais de 8 h, ou entregue antes do passo 2) volta por replay: `GET /v1/events?channel_id=…&status=pending&since=<ISO 8601>` lista, e `POST /v1/events/{id}/replay` reenvia cada um. O Zapichat guarda os eventos por até 30 dias.

Numa recusa de envio, o log do worker traz `zapichat: envio recusado … code=… request_id=…`. O `request_id` é o que o suporte do Zapichat pede, e no `send_rejected` é o único caminho: mexer na mensagem não resolve.

### Saída para a Cloud API

Quando a Thrust tiver o token próprio:

1. Cadastrar a URL `https://<app>/webhook` no app da Meta, com o campo `messages`. Os dois caminhos passam a entregar ao mesmo tempo, e a mensagem repetida é descartada pelo `waMessageId`.
2. No worker, esvaziar as três `ZAPICHAT_*`, preencher `META_ACCESS_TOKEN` e publicar.
3. Desligar o canal: `POST /v1/channels/{channel_id}/disconnect`. Conferir `meta_revoked` na resposta: a inscrição do app do Zapichat é por WABA, e o número de produção está na mesma conta. Pedir a quem administra a WABA que remova o app do Zapichat no Business Manager, o que o Zapichat não faz.
4. Remover o código, como descrito no plano.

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

**Medição em staging (03/12/2026, primeiro deploy, sem carga):** `max_connections` = 25 e 3 reservadas, o que deixa 22 conexões para o app. O agente de gerenciamento da DO usa uma. Em repouso havia 7 conexões do `doadmin`, uma delas a sessão da medição. A conta esperada, de até 15, cabe com folga, então o banco de 1 GiB serve. As conexões não informam `application_name`, por isso a medição não separa os componentes.
