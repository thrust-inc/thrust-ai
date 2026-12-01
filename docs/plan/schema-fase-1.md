# Schema do banco — módulo de atendimento (Fase 1)

As 30 tabelas da [especificação](https://claude.ai/artifact/BFdYNkCD1mJQCVfsdjvdZH) (rev. 935), com os campos das lacunas resolvidas no [plano](plano-desenvolvimento-fase-1.md). Os campos vindos de lacunas trazem o número delas no comentário (por exemplo, `A5`). O comentário "plano" marca um campo que o plano precisou e que a spec não lista.

Convenções da spec:
- Tabelas em PascalCase. Campos em camelCase, também no banco, sem `@map`. Valores de enum em snake_case.
- Todas as tabelas têm `createdAt` e `updatedAt`, omitidos nos diagramas.
- Produtos, Tipologias, PerfisComprador, NotasProduto e JanelasVisita também têm `createdBy` e `updatedBy`, opcionais.
- As tabelas do Graphile Worker ficam no schema `graphile_worker`, fora do Prisma.

## Visão geral

Só as relações entre as tabelas. As referências a Users (`agendadaPor`, `relatadoPor`, `qualificadoPor`, `vistaPor`, `concedidoPor`, `Eventos.userId`) ficam de fora para o diagrama continuar legível. Elas aparecem nos diagramas por grupo.

```mermaid
erDiagram
  Tenants ||--o{ TenantUsers : ""
  Users ||--o{ TenantUsers : ""
  Roles ||--o{ TenantUsers : ""
  Tenants |o--o{ Roles : "papel personalizado"
  Roles ||--o{ Permissions : ""

  Tenants ||--o{ Produtos : "incorporadora"
  Tenants ||--o{ AcessosLead : ""
  Leads ||--o{ AcessosLead : ""
  Produtos ||--o{ AcessosLead : ""

  Leads ||--o{ Conversas : ""
  WaAccounts ||--o{ Conversas : ""
  WaAccounts ||--o{ Templates : ""
  Conversas ||--o{ AtribuicoesAnuncio : ""
  AnunciosMeta ||--o{ AtribuicoesAnuncio : ""
  Conversas }o--o| AtribuicoesAnuncio : "atribuição ativa"
  Conversas }o--o| Produtos : "produto ativo"
  Conversas ||--o{ Mensagens : ""
  Templates |o--o{ Mensagens : ""
  Mensagens |o--o{ Midias : ""
  Produtos |o--o{ Midias : "mídia do produto"

  Conversas ||--o{ Turns : ""
  Visitas |o--o{ Turns : "envio de visita"
  Turns |o--o{ Mensagens : ""
  Turns ||--o{ ToolCalls : ""
  Conversas ||--o{ EventosMeta : ""
  AtribuicoesAnuncio ||--o{ EventosMeta : ""
  Tenants ||--o{ Notificacoes : ""
  Conversas ||--o{ Notificacoes : ""
  Visitas |o--o{ Notificacoes : ""

  Produtos ||--o{ Tipologias : ""
  Produtos ||--o{ PerfisComprador : ""
  Tipologias |o--o{ PerfisComprador : ""
  Produtos ||--o{ NotasProduto : ""
  Tipologias |o--o{ NotasProduto : ""

  Produtos ||--o{ JanelasVisita : ""
  Produtos ||--o{ BloqueiosVisita : ""
  Leads ||--o{ Visitas : ""
  Produtos ||--o{ Visitas : ""
  Conversas ||--o{ Visitas : ""
  Visitas ||--o{ ResultadosVisita : ""
  Leads ||--o| DadosLead : ""
  Leads ||--o{ Qualificacoes : ""
  Produtos ||--o{ Qualificacoes : ""
  PerfisComprador |o--o{ Qualificacoes : ""

  EventosEntrada {
    string id PK
  }
  Eventos {
    string id PK
  }
```

EventosEntrada e Eventos não têm FK. EventosEntrada guarda o payload bruto do webhook. Eventos é o log de auditoria e aponta para qualquer entidade por `entidade` e `entidadeId`.

## Acesso e auditoria

```mermaid
erDiagram
  Tenants ||--o{ TenantUsers : ""
  Users ||--o{ TenantUsers : ""
  Roles ||--o{ TenantUsers : ""
  Tenants |o--o{ Roles : ""
  Roles ||--o{ Permissions : ""
  Users |o--o{ Eventos : "ator usuario"

  Tenants {
    string id PK
    string nome
    enum tipo "plataforma, incorporadora, imobiliaria, corretor"
  }
  Users {
    string id PK
    string nome "plano"
    string email UK "plano, B2"
    string senhaHash "plano, B2"
  }
  TenantUsers {
    string id PK
    string userId FK "UK com tenantId"
    string tenantId FK
    string roleId FK
  }
  Roles {
    string id PK
    string tenantId FK "vazio nos papéis do sistema"
    string nome
  }
  Permissions {
    string id PK
    string roleId FK
    string chave "recurso.acao, constante do código"
  }
  Eventos {
    string id PK
    string tipo
    string entidade
    string entidadeId
    enum ator "agente, usuario, sistema"
    string userId FK "quando ator = usuario"
    json dados "antes e depois"
    datetime createdAt "só inserção"
  }
```

## Canal e conversa

```mermaid
erDiagram
  Leads ||--o{ Conversas : ""
  WaAccounts ||--o{ Conversas : ""
  Leads ||--o{ AcessosLead : ""
  Conversas ||--o{ AtribuicoesAnuncio : ""
  AnunciosMeta ||--o{ AtribuicoesAnuncio : ""
  Conversas ||--o{ Mensagens : ""
  Mensagens |o--o{ Midias : ""

  WaAccounts {
    string id PK
    string wabaId "plano"
    string phoneNumberId "plano"
    string datasetId "dataset da Conversions API"
  }
  Leads {
    string id PK
    string telefone UK "opcional"
    string bsuid UK "opcional"
    string nomePerfil "A6"
    string nomeCompleto "A6"
  }
  AcessosLead {
    string id PK
    string leadId FK
    string tenantId FK "índice com leadId"
    enum motivo "qualificado, agendou, compartilhado"
    string produtoId FK
    string concedidoPor FK "Users, opcional"
    datetime createdAt
  }
  Conversas {
    string id PK
    string leadId FK "UK com waAccountId"
    string waAccountId FK
    enum status "ativa, com_humano, encerrada"
    datetime dataUltimaEntrada
    datetime dataOptOut
    string atribuicaoAtivaId FK
    string produtoAtivoId FK
    enum motivoParada "sem_resposta, desqualificado, qualificado_sem_visita, visita_sem_avanco, opt_out"
    datetime dataParada
    int nudgesEnviados
    datetime dataUltimoNudge
  }
  AtribuicoesAnuncio {
    string id PK
    string conversaId FK
    string anuncioId FK
    string ctwaClid "vazio em Status"
    string sourceId
    datetime dataReferral
  }
  Mensagens {
    string id PK
    string conversaId FK
    string turnId FK "opcional"
    string templateId FK "opcional, plano"
    enum direcao "entrada, saida"
    enum origem "lead, agente, template, fallback, humano, sistema (A16)"
    string texto "plano, já limpo de CPF e cartão"
    string waMessageId UK
    datetime dataWhatsapp "plano, ordem por conversa"
    enum status "pendente, enviando, enviada, falhou, incerta"
    datetime lockedUntil
    enum statusEntrega "enviada, entregue, lida, falhou"
    string codigoErro "plano, código da Meta"
    boolean interna "marcador interno no CHAT"
  }
  EventosEntrada {
    string id PK
    json payload
    datetime dataRecebimento
    datetime dataProcessamento "apagado 30 dias depois"
  }
  Midias {
    string id PK
    enum direcao "A8: recebida, enviada"
    string produtoId FK "A8, mídia do produto"
    string tipologiaId FK "A8"
    string mensagemId FK "A8, mídia recebida"
    string tipo "A8"
    string mime "A8"
    int tamanho "A8"
    string storageKey "A8, Spaces"
    string waMediaId "A8"
    string descricao "A8, o que o agente lê"
  }
```

## Agente e filas

```mermaid
erDiagram
  Turns ||--o{ ToolCalls : ""
  Turns |o--o{ Mensagens : ""
  WaAccounts ||--o{ Templates : ""
  AtribuicoesAnuncio ||--o{ EventosMeta : ""
  Visitas |o--o{ Notificacoes : ""
  Users |o--o{ Notificacoes : "vistaPor"

  Turns {
    string id PK
    string conversaId FK
    string visitaId FK "envio de visita"
    enum trigger "mensagem_lead, nudge, confirmacao, lembrete, verificacao"
    enum status "pendente, rodando, ok, falhou, substituido"
    datetime runAt "debounce"
    datetime primeiraMensagemEm "plano, teto de 20 s do debounce"
    datetime startedAt "A4, prazo de 60 s"
    string lockedBy
    datetime lockedUntil "lease de 90 s"
    int attempts
    string lastError
    int tokens
    decimal cost
    string promptVersion "A14"
    string modelo "A15"
  }
  ToolCalls {
    string id PK
    string turnId FK
    string callId
    string tool
    json args
    json result
  }
  Templates {
    string id PK
    string waAccountId FK
    string nome
    string idioma
    string categoria
    json variaveis
    string statusAprovacao
    string finalidade
  }
  EventosMeta {
    string id PK
    string conversaId FK
    string atribuicaoId FK
    string eventName "QualifiedLead, Purchase"
    string eventId UK "por atribuição e tipo"
    datetime eventTime
    enum status "pendente, enviado, erro, nao_enviavel"
    json lastResponse
  }
  Notificacoes {
    string id PK
    string tenantId FK
    string conversaId FK
    string visitaId FK "opcional"
    enum tipo "handoff, visita_nova"
    json payload
    datetime vistaEm "B5"
    string vistaPor FK "B5, Users"
  }
```

Notificacoes é o registro dos avisos no painel, e não mais de e-mails (B5).

## Produto

```mermaid
erDiagram
  Produtos ||--o{ Tipologias : ""
  Produtos ||--o{ PerfisComprador : ""
  Tipologias |o--o{ PerfisComprador : "FK composta com produtoId"
  Produtos ||--o{ NotasProduto : ""
  Tipologias |o--o{ NotasProduto : "FK composta com produtoId"

  Produtos {
    string id PK
    string tenantId FK "incorporadora"
    string nome
    enum status "rascunho, ativo, pausado, encerrado"
    string descricao "resumo de buscarProdutos"
    string endereco
    string bairro
    string cidade
    string uf
    decimal latitude
    decimal longitude
    string fusoHorario "IANA, padrão America/Sao_Paulo"
    enum estagioObra "pre_lancamento, lancamento, em_obra, pronto"
    date dataPrevisaoEntrega
    decimal rendaMinima
    decimal entradaMinima
    string[] financiamentosAceitos
    string[] regioesAtendidas
    int prazoMaximoMeses
    string siteUrl
  }
  Tipologias {
    string id PK "UK com produtoId"
    string produtoId FK
    string nome
    int dormitorios
    int suites "opcional"
    decimal areaMinM2
    decimal areaMaxM2
    enum enquadramento "his, hmp, mercado_livre; opcional"
    decimal precoMin
    decimal precoMax
    decimal parcelaMin
    decimal rendaMinima "opcional, sobrepõe a do produto"
    decimal rendaMaxima "opcional, teto HIS e HMP"
    int unidadesDisponiveis
    datetime dataAtualizacaoUnidades
    enum status "disponivel, esgotada"
  }
  PerfisComprador {
    string id PK
    string produtoId FK
    string tipologiaId FK "opcional"
    string codigo "S1, O3; UK por produto"
    string nome
    string descricao
    string ganchoPrincipal
    string objecaoCentral
    string perguntaQualificacao
    string perfilFinanceiro "fora do cálculo"
    enum status "confirmada, hipotese, inativa"
  }
  NotasProduto {
    string id PK
    string produtoId FK
    string tipologiaId FK "opcional"
    enum tipo "diferencial, objecao, restricao, proibido, faq"
    string titulo
    string texto
    enum status "confirmado, a_confirmar"
    string fonte
  }
  AnunciosMeta {
    string id PK
    string sourceId UK "plano, id do anúncio no referral"
  }
```

A spec não lista os campos de AnunciosMeta. Eles dependem do uso da Marketing API (decisão 6).

## Visitas e qualificação

```mermaid
erDiagram
  Produtos ||--o{ JanelasVisita : ""
  Produtos ||--o{ BloqueiosVisita : ""
  Leads ||--o{ Visitas : ""
  Produtos ||--o{ Visitas : ""
  Visitas ||--o{ ResultadosVisita : ""
  Leads ||--o| DadosLead : ""
  Leads ||--o{ Qualificacoes : ""
  Produtos ||--o{ Qualificacoes : ""
  PerfisComprador |o--o{ Qualificacoes : ""
  Users |o--o{ Visitas : "agendadaPor"
  Users |o--o{ ResultadosVisita : "relatadoPor"
  Users |o--o{ Qualificacoes : "qualificadoPor"

  JanelasVisita {
    string id PK
    string produtoId FK
    int diaSemana "A7"
    time horaInicio "A7, hora local do produto"
    time horaFim "A7"
    int duracaoSlotMin "A7, padrão 60"
    int capacidade "A7, vazio = sem limite"
  }
  BloqueiosVisita {
    string id PK
    string produtoId FK
    datetime inicio "A7"
    datetime fim "A7"
    string motivo "A7"
  }
  Visitas {
    string id PK
    string leadId FK "A5"
    string produtoId FK "A5"
    string conversaId FK "A5"
    datetime dataHora
    enum status "agendada, realizada, nao_compareceu, cancelada, sem_resultado"
    string agendadaPor FK "Users, vazio = agente"
    datetime dataEnvioConfirmacao
    datetime dataEnvioLembrete
    datetime dataEnvioVerificacao1
    datetime dataEnvioVerificacao2
  }
  ResultadosVisita {
    string id PK
    string visitaId FK
    enum origem "lead, equipe"
    enum resultado "realizada, nao_compareceu, cancelada, nao_informado"
    enum impressao "positiva, duvida, negativa"
    string motivo
    string relatadoPor FK "Users, quando equipe"
    datetime dataRelato
  }
  DadosLead {
    string id PK
    string leadId FK "UK"
    enum finalidade "morar, investir"
    string[] regioes
    decimal renda
    decimal parcela
    int prazoMeses
    string quemDecideJunto
    string financiamento
  }
  Qualificacoes {
    string id PK
    string leadId FK "UK com produtoId"
    string produtoId FK
    enum status "em_andamento, qualificado, desqualificado"
    string motivoDesqualificacao
    string perfilCompradorId FK
    json objecoes
    enum origem "agente, equipe, manual"
    string qualificadoPor FK "Users, quando equipe"
    string motivoManual
  }
```

## Índices únicos e restrições

Os índices únicos parciais ficam no `schema.prisma`, com `@@unique(..., where: { ... })` e a preview feature `partialIndexes` (Prisma 7.4 ou mais novo). Assim o Prisma os conhece e não gera `DROP INDEX` nas migrations seguintes. Só o trigger que torna Eventos somente de inserção fica em SQL escrito à mão.

| Tabela | Restrição | Para quê |
| --- | --- | --- |
| Turns | Único parcial em `conversaId` onde status = `pendente` | No máximo um Turn pendente por conversa |
| Turns | Único parcial em `conversaId` onde status = `rodando` | No máximo um Turn rodando por conversa |
| Mensagens | Único parcial em `conversaId` onde status = `enviando` | Uma mensagem saindo por vez por conversa |
| Mensagens | Único em `waMessageId` | Dedupe de evento repetido da Meta |
| Visitas | Único parcial em (`leadId`, `produtoId`) onde status = `agendada` (A5) | Uma visita ativa por lead e produto |
| Qualificacoes | Único em (`leadId`, `produtoId`) | Upsert da qualificação |
| EventosMeta | Único em `eventId` | Um evento por atribuição e tipo |
| Conversas | Único em (`leadId`, `waAccountId`) | Uma conversa por lead e número |
| TenantUsers | Único em (`userId`, `tenantId`) | Um papel por usuário em cada tenant |
| PerfisComprador | Único em (`produtoId`, `codigo`) | O código é o valor do enum de `definirPerfilComprador` |
| Tipologias | Único em (`produtoId`, `id`) | FK composta de PerfisComprador e NotasProduto |
| AcessosLead | Índice em (`tenantId`, `leadId`) | Escopo de dados por tenant |
| DadosLead | Único em `leadId` | Uma linha por lead |
