# Schema do banco — módulo de atendimento (Fase 1)

As 30 tabelas da [especificação](https://claude.ai/artifact/BFdYNkCD1mJQCVfsdjvdZH) (rev. 935), mais CategoriasUnidade e PoliticasProduto (A19), as quatro do login (Sessoes, Contas, Verificacoes e LimitesTaxa, B2), Convites (B10) as duas tabelas das evals, e RespostasObjetivo e Retomadas (do [plano dos modelos de atendimento](modelos-de-atendimento.md)), 41 no total, com os campos das lacunas resolvidas no [plano](plano-desenvolvimento-fase-1.md). Os campos vindos de lacunas trazem o número delas no comentário (por exemplo, `A5`). O comentário "plano" marca um campo que o plano precisou e que a spec não lista.

Convenções da spec:

- Tabelas em PascalCase. Campos em camelCase, também no banco, sem `@map`. Valores de enum em snake_case.
- Todas as tabelas têm `createdAt` e `updatedAt`, omitidos nos diagramas.
- Produtos, Tipologias, CategoriasUnidade, PoliticasProduto, PerfisComprador, NotasProduto e JanelasVisita também têm `createdBy` e `updatedBy`, opcionais.
- As tabelas do Graphile Worker ficam fora do Prisma, no schema de `GRAPHILE_WORKER_SCHEMA`: `graphile_worker` na produção e `public` no preview, cujo banco de dev não deixa criar schema.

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
  Conversas ||--o{ RespostasObjetivo : ""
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
  Produtos ||--o{ CategoriasUnidade : ""
  Produtos ||--o{ PoliticasProduto : ""
  Produtos ||--o{ PerfisComprador : ""
  Produtos ||--o{ NotasProduto : ""
  Tipologias |o--o{ NotasProduto : ""
  Produtos |o--o{ AnunciosMeta : ""
  PerfisComprador |o--o{ AnunciosMeta : ""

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
  Users ||--o{ Sessoes : ""
  Users ||--o{ Contas : ""
  Tenants ||--o{ Convites : ""
  Roles |o--o{ Convites : "papel do convite"
  Users ||--o{ Convites : "quem convidou"

  Tenants {
    string id PK
    string nome
    enum tipo "plataforma, incorporadora, imobiliaria, corretor"
  }
  Users {
    string id PK
    string nome "plano"
    string email UK "plano, B2"
    boolean emailVerificado "B2, exigido pela biblioteca"
    string imagem "B2, exigido pela biblioteca, vazio"
  }
  Sessoes {
    string id PK
    string token UK "B2, vai no cookie"
    string userId FK "apaga junto com o usuário"
    datetime expiraEm
    string ip
    string userAgent
  }
  Contas {
    string id PK
    string userId FK "apaga junto com o usuário"
    string contaId "UK com provedorId"
    string provedorId "credential = e-mail e senha"
    string senha "B2, hash scrypt"
  }
  Convites {
    string id PK
    string tenantId FK
    string roleId FK "B10, vazio se o papel for apagado"
    string email "B10, normalizado"
    string nome "opcional"
    enum status "pendente, aceito, revogado"
    string tokenHash UK "B10, SHA-256 do token do link"
    datetime expiraEm "72 h depois do envio"
    int envios "no máximo 5"
    datetime enviadoEm
    string falhaEnvio "código do erro do provedor"
    string convidadoPorUserId FK
    datetime aceitoEm
    string aceitoPorUserId FK
    datetime revogadoEm
    string revogadoPorUserId FK
  }
  Verificacoes {
    string id PK
    string identificador
    string valor
    datetime expiraEm
  }
  LimitesTaxa {
    string id PK
    string chave UK "B2, IP e rota"
    int contagem
    bigint ultimaRequisicao "em milissegundos"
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
    string nome "UK com tenantId"
    boolean administrador "B11, um por tenant, não editável"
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

O login é do Better Auth (plano, B2), que lê e grava Users, Sessoes, Contas, Verificacoes e LimitesTaxa. A senha fica em Contas, e não em Users. Contas tem ainda as colunas de OAuth que a biblioteca exige (`accessToken`, `refreshToken`, `idToken`, `accessTokenExpiresAt`, `refreshTokenExpiresAt` e `scope`), vazias na Fase 1. Verificacoes guarda valores de uso único da biblioteca e não tem uso. Apagar a linha de Sessoes encerra a sessão na requisição seguinte.

As pessoas entram no painel por convite (plano, B10). Convites guarda o e-mail, o cliente e o papel de quem foi chamado. O token do link não é gravado: `tokenHash` é o SHA-256 dele, trocado pelo worker a cada envio, e vale até `expiraEm`. O usuário só é criado no aceite, que muda o convite de `pendente` para `aceito` e apaga o hash. Verificacoes, da biblioteca de login, segue sem uso: o convite tem tabela própria. As rotas públicas do convite contam as tentativas por IP em LimitesTaxa, com chaves `convite:<rota>:<ip>`, e o limite de convites por pessoa usa `convites:ator:<userId>`.

Os papéis são de cada cliente (plano, B11). O papel com `administrador` não tem linhas em Permissions: vale por todas as permissões do escopo do tenant, calculadas no código. As permissões têm escopo, de cliente (`conversas.responder`, `conversas.assumir`, `alertas.ver`, `usuarios.gerir`, `papeis.gerir`) ou de plataforma (`tenants.gerir`), e uma chave fora do escopo do tenant é ignorada. O papel sem tenant é do sistema e só vale no tenant da plataforma.

Eventos do módulo de usuários, sempre com o `tenantId` em `dados` e sem token nem senha:

| Entidade | Tipos                                                                                                                                                                             |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tenants  | `tenant_criado`                                                                                                                                                                   |
| Roles    | `papel_criado`, `papel_alterado` (permissões adicionadas e removidas), `papel_removido`                                                                                           |
| Convites | `convite_criado`, `convite_reenviado`, `convite_enviado`, `convite_envio_falhou`, `convite_nao_enviado` (o e-mail já pertence a um cliente), `convite_revogado`, `convite_aceito` |
| Users    | `usuario_criado`, `usuario_vinculado` (conta que já existia), `usuario_papel_alterado`, `usuario_removido`                                                                        |

## Canal e conversa

```mermaid
erDiagram
  Leads ||--o{ Conversas : ""
  WaAccounts ||--o{ Conversas : ""
  Leads ||--o{ AcessosLead : ""
  Conversas ||--o{ AtribuicoesAnuncio : ""
  AnunciosMeta ||--o{ AtribuicoesAnuncio : ""
  Conversas ||--o{ RespostasObjetivo : ""
  Conversas ||--o{ Mensagens : ""
  Mensagens |o--o{ Midias : ""

  WaAccounts {
    string id PK
    string wabaId "plano"
    string phoneNumberId UK "plano, o número do agente no ambiente"
    string datasetId "dataset da Conversions API"
    boolean portao "A46, chave do portão para a conversa sem produto"
    string perguntaPortao "A46, a pergunta geral"
  }
  Leads {
    string id PK
    string telefone UK "opcional"
    string bsuid UK "opcional"
    string nomePerfil "A6"
    string nomeCompleto "A6"
    string nomePreferido "A46, como o lead pediu para ser chamado; nomeCompleto é o da visita"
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
    datetime dataPedidoOptOut "B7, à espera da confirmação"
    string atribuicaoAtivaId FK
    string produtoAtivoId FK
    string produtoOrigemId FK "A37, produto do anúncio pelo qual o lead chegou; a regra de indicação é a dele"
    enum motivoParada "sem_resposta, desqualificado, qualificado_sem_visita, visita_sem_avanco, opt_out"
    datetime dataParada
    int nudgesEnviados
    datetime dataUltimoNudge
    boolean conversaReal "A45, o lead conversou de fato, no julgamento do agente, ou qualificou ou agendou (A47); sem isso não há nudge"
    datetime dataConversaReal "A47, a primeira vez em que a marca ficou verdadeira"
    string turnoConversaReal "A47, turno que marcou por último; nele, o false do agente não apaga a marca"
    datetime dataPrimeiraPassagem "A48, a primeira vez em que a conversa foi para a equipe"
    enum etapaPortao "A46: pendente, pergunta, nome, aberto"
    int tentativasPortao "A46, vezes sem resposta na etapa atual, até 2"
    string perguntaPortao "A46, a pergunta do produto como foi enviada"
    string respostaPortao "A46, o que o lead respondeu a ela"
    string nomeOferecidoPortao "A46, o nome que um sim confirma"
    enum motivoAberturaPortao "A46: respondeu, pergunta_concreta, outro_pedido, verificador_falhou, equipe; vazio = não passou pelo portão"
    datetime dataAberturaPortao "A46"
  }
  AtribuicoesAnuncio {
    string id PK
    string conversaId FK
    string anuncioId FK
    string ctwaClid "vazio em Status"
    string sourceId
    string titulo "A41, headline do referral"
    string corpo "A41, body do referral"
    datetime dataReferral
  }
  RespostasObjetivo {
    string id PK
    string conversaId FK "UK com chave"
    string chave "objetivo na definição do modelo de atendimento"
    string valor "valor da opção ou o texto da resposta livre"
  }
  Retomadas {
    string id PK
    string modelo "código do modelo de atendimento; UK com ordem"
    int ordem
    int prazoMinutos "contado da última mensagem do lead"
    string template "nome do template; obrigatório acima de 24 h"
    string orientacao "o que o agente pretende, quando é ele que escreve"
    string updatedBy
  }
  Mensagens {
    string id PK
    string conversaId FK
    string turnId FK "opcional"
    string templateId FK "opcional, plano"
    json templateParametros "variáveis do template, por nome"
    enum direcao "entrada, saida"
    enum origem "lead, agente, template, fallback, humano, sistema (A16)"
    string texto "plano, já limpo de CPF e cartão"
    string waMessageId UK
    datetime dataWhatsapp "plano, ordem por conversa"
    enum status "pendente, enviando, enviada, falhou, incerta"
    datetime lockedUntil
    int tentativas "tentativas de envio além da primeira; 5 no total"
    datetime dataIncerta "desde quando está incerta; prazo de 5 min da reconciliação"
    datetime proximaTentativaEm "a partir de quando a repetição pode sair"
    enum statusEntrega "enviada, entregue, lida, falhou"
    string codigoErro "plano, código da Meta"
    boolean interna "marcador interno no CHAT"
    json opcoes "saída: botões ou lista enviados (objetivo, formato, itens)"
    string opcaoId "entrada: id da opção em que o lead tocou"
    string formulario "entrada: mensagem pronta de formulário lida nela, como codigo:resultado"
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
    string_array moderacao "categorias que a Moderation marcou na imagem"
    datetime moderadaEm "vazio = a imagem não passou pela Moderation"
    datetime buscaPedidaEm "a equipe pediu no painel o arquivo que o turno não guardou"
    datetime buscaFalhouEm "a última busca pedida não trouxe o arquivo"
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
    int tokensEntrada "soma de todas as idas ao modelo, inclusive descartadas"
    int tokensSaida "idem"
    int tokensCacheLido "parte da entrada lida do cache"
    int tokensCacheGravado "parte da entrada gravada no cache"
    string promptVersion "A14"
    string modelo "A15"
    int tokensPortaoEntrada "A46, do verificador"
    int tokensPortaoSaida "A46"
    string modeloPortao "A46"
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
    string corpo "texto como está na Meta, com as variáveis em {{nome}}"
    json variaveis
    string statusAprovacao
    string finalidade
  }
  EventosMeta {
    string id PK
    string conversaId FK
    string atribuicaoId FK
    enum destino "A44: mensagens (otimização das campanhas), offline (públicos)"
    string eventName "por momento; mensagens: LeadSubmitted, QualifiedLead, InitiateCheckout; offline: ViewContent, Lead, Schedule"
    string eventId UK "por atribuição, destino e nome"
    datetime eventTime
    enum status "pendente, enviado, erro, nao_enviavel"
    json lastResponse
  }
  Notificacoes {
    string id PK
    string tenantId FK
    string conversaId FK
    string visitaId FK "opcional"
    enum tipo "handoff, visita_nova, indicacao_pendente"
    json payload
    datetime vistaEm "B5"
    string vistaPor FK "B5, Users"
  }
```

Notificacoes é o registro dos avisos no painel, e não mais de e-mails (B5). O aviso `indicacao_pendente` marca o lead sem produto a indicar (A37): o payload traz o motivo (`produto_nao_serve`, `pediu_outro_produto` ou `sem_produto`) e o produto de origem, e há um só aviso não visto por conversa e motivo.

Templates acompanha a Meta sozinha (B8, C3): o worker lista os templates da conta na subida e a cada 5 minutos, e o Agendador lê nome, corpo e variáveis da linha aprovada. Cada ambiente tem o próprio número e o próprio banco, com a linha dele em WaAccounts: a produção usa o número do agente, e o preview, o número de teste da BM, em outra WABA.

## Produto

O catálogo tem três camadas (A19): o produto (Produtos, Tipologias, CategoriasUnidade, PoliticasProduto, NotasProduto), a persona (PerfisComprador, que pertence ao produto) e o anúncio (AnunciosMeta, que aponta para produto e persona). Ver o [mapa de ingestão](../mapa-ingestao-torre-bela-vista.md).

```mermaid
erDiagram
  Produtos ||--o{ Tipologias : ""
  Produtos ||--o{ CategoriasUnidade : ""
  Produtos ||--o{ PoliticasProduto : ""
  Produtos ||--o{ PerfisComprador : ""
  Produtos ||--o{ NotasProduto : ""
  Tipologias |o--o{ NotasProduto : "FK composta com produtoId"
  CategoriasUnidade |o--o{ Tipologias : "FK composta com produtoId"
  Produtos |o--o{ AnunciosMeta : ""
  PerfisComprador |o--o{ AnunciosMeta : "FK composta com produtoId"

  Produtos {
    string id PK
    string tenantId FK "incorporadora"
    string codigo UK "C7, chave do script de import"
    string nome
    enum status "rascunho, ativo, pausado, encerrado"
    enum indicacao "A37: nenhum (padrão), mesma_incorporadora, todos; vale nos dois sentidos"
    string codigoAnuncio UK "A41, o produto no nome da campanha, normalizado"
    string descricao "resumo de buscarProdutos"
    string endereco
    string bairro
    string cidade
    string uf
    string enderecoVisita "local da visita quando não é o endereço do produto (stand); vazio = endereço do produto"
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
    string[] precoPlantaExige "A29, o que o lead informa antes do preço de uma planta; vazio = regra geral"
    json assuntosReservados "o que o agente sabe e não diz ao lead: assunto, saber, dizer e termos vetados"
    string rotuloAtendente "A19"
    enum[] formatosAtendimento "A19, visita_presencial, reuniao_online"
    json criteriosQualificacao "A19, obrigatórios e condicionais; semImovelProprio exige não ter imóvel próprio; impeditivos (A36)"
    json faixasRenda "A19, codigo, rotuloCliente, deSm, ateSm"
    boolean portao "A46, chave do portão; só liga com a pergunta"
    string perguntaPortao "A46"
    string mensagensProntas "A46, lista; reserva para o anúncio que vem sem a mensagem pronta"
    string modeloAtendimento "código da definição do modelo de atendimento; vazio = sem modelo"
    json formularios "formulários cuja mensagem pronta é reconhecida: codigo, mensagens e respostas"
  }
  Tipologias {
    string id PK "UK com produtoId"
    string produtoId FK
    string codigo "A19, UK por produto"
    string nome "a planta; repete-se entre as tipologias dela (A29)"
    string descricao "A19, da planta"
    int dormitorios
    int suites "opcional"
    decimal areaM2 "A30, uma área só; planta com duas áreas são duas tipologias"
    string categoriaId FK "A29, opcional, composta com produtoId"
    int vagas "A29, opcional"
    decimal precoMin "a partir de; vazio = o atendente confirma (A29)"
    decimal precoMax
    decimal parcelaMin
    decimal rendaMinima "opcional, sobrepõe a do produto"
    int unidadesDisponiveis
    datetime dataAtualizacaoUnidades
    enum status "disponivel, esgotada"
  }
  CategoriasUnidade {
    string id PK
    string produtoId FK
    string codigo "A19, interno, UK por produto"
    string rotuloCliente "A19"
    decimal tetoRendaSm "A19, vazio = sem teto"
    enum[] usosPermitidos "A19, moradia, locacao_tradicional, locacao_temporada"
    string observacao
  }
  PoliticasProduto {
    string id PK
    string produtoId FK
    enum tipo "A19, UK por produto"
    json valor "A19, forma por tipo"
    string textoCliente "A19"
    enum exposicao "A19, proativo, reativo, interno, com_renda"
    string observacao
  }
  PerfisComprador {
    string id PK "UK com produtoId"
    string produtoId FK
    string codigo "UK por produto"
    string nome
    boolean padrao "A19, uma por produto"
    enum status "A19, ativa, pausada, bloqueada"
    string codigoAnuncio "A41, a persona nos nomes de anúncio (P1); UK por produto"
    string hipotese "A19"
    string tom "A19"
    int emojisMaximo "A19"
    string anguloConexao "A19"
    string ganchoPadrao "A19"
    string[] descobrirAntesDoConvite "A19"
    enum regraRenda "A19, sempre, se_financiado"
    string[] perguntasComplementares "A19"
    string[] camposHandoffExtras "A19"
    string[] armadilhas "A19"
    string[] argumentosLocais "A19"
    string[] exemplosFala "A19"
    string[] tipologiasFoco "A19, nomes das plantas do produto (A29)"
    string[] categoriasElegiveis "A19, códigos de CategoriasUnidade"
    enum[] formatosAtendimento "A19"
    json instrucoesPorPolitica "A19, por tipo de política"
    string rotuloAtendente "A19, sobrepõe o do produto"
  }
  NotasProduto {
    string id PK
    string produtoId FK
    string tipologiaId FK "opcional"
    enum tipo "fato, diferencial, objecao, restricao, proibido, faq, pendencia"
    string tema "A19"
    string titulo
    string texto "nas objeções, a resposta aprovada"
    string perguntaAntes "A19, objeções"
    string rotuloBotao "dúvida frequente: rótulo do botão, até 20 caracteres"
    boolean oferecerNoConvite "dúvida frequente: o agente oferece no convite"
    string naoDizer "dúvida frequente: limite da resposta"
    string quandoOferecer "dúvida frequente: para quem faz mais sentido"
    enum exposicao "A19, proativo, reativo, interno, com_renda"
    string fonte
  }
  AnunciosMeta {
    string id PK
    string sourceId UK "plano, id do anúncio no referral"
    string nome "A20, ex.: servidor_c03; na sincronização, o criativo da convenção"
    string campanha "A41, nome da campanha na Meta"
    string conjunto "A41, nome do conjunto na Meta"
    datetime sincronizadoEm "A41, primeira leitura na Meta; vazio = nunca lido"
    string produtoId FK "A20, vazio = anúncio desconhecido"
    string perfilCompradorId FK "A20, persona que o anúncio mirava; vazio = sem persona"
    string gancho "A20"
    string textoAnuncio "A20"
    string cta "A20"
    string mensagemPronta "A46, o texto que o anúncio deixa pronto para o lead enviar; acompanha a Meta"
  }
```

PerfisComprador é a persona do produto. Não há cadastro global: o mesmo código (por exemplo, `casal`) pode existir em vários produtos, cada um com as próprias regras. A persona não aponta para uma tipologia; `tipologiasFoco` e `categoriasElegiveis` são preferências, validadas na carga.

A persona do anúncio (`AnunciosMeta.perfilCompradorId`) é só um dado sobre a origem do lead. A persona do lead fica em `Qualificacoes.perfilCompradorId` e é definida pelo agente, com `definirPerfilComprador`, a partir do que o lead conta. Enquanto está vazia, vale a persona padrão do produto; se nenhuma persona serve ao lead, fica vazia. Uma persona que sai do ar deixa de valer como persona do lead.

O que é verdade do produto fica em PoliticasProduto, CategoriasUnidade e NotasProduto. Não há status de validação: item preenchido vale, e item em branco (política sem valor, nota sem texto) não tem resposta, e o agente diz que o especialista confirma. A persona só diz como agir diante de cada política (`instrucoesPorPolitica`). A tool de produto não devolve nada `interno` e troca códigos de categoria pelo `rotuloCliente` (A22). `exposicao` não tem padrão: quem carrega a ficha decide. O item `com_renda` fala das categorias de unidade: fica fora do resumo e só sai pela consulta do tema depois que o lead informou a renda; antes disso, a consulta diz que falta a renda. O resumo do produto não lista as categorias.

AnunciosMeta acompanha a conta de anúncios (A41). O worker lê a lista da conta de tempos em tempos e busca na hora o anúncio que chega num `referral` e ainda não foi lido. O que a Meta diz do anúncio entra onde a linha está em branco. O produto e a persona saem dos nomes da campanha e do anúncio, pelo `codigoAnuncio` do catálogo, e só são dados ao anúncio que ainda não tem produto: o vínculo feito à mão não é desfeito. Anúncio com nome fora da convenção fica sem produto.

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
  PerfisComprador |o--o{ Qualificacoes : "persona do lead, definida pelo agente, FK composta com produtoId"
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
    enum finalidade "morar, investir, base_na_cidade, uso_misto"
    enum usoPretendido "A21, moradia, locacao_tradicional, locacao_temporada"
    string paraQuem "A23"
    string motivacao "A23"
    string situacaoMoradia "A23"
    string[] regioes
    decimal renda
    decimal rendaMinSm "A23, faixa em salários mínimos"
    decimal rendaMaxSm "A23"
    boolean rendaRecusada "A23, prefiro não informar"
    decimal parcela
    int prazoMeses
    enum formaPagamento "A23, a_vista, financiado, a_definir"
    string fgtsOuEntrada "A23"
    string quemDecideJunto
    string financiamento
    boolean possuiImovel "tem imóvel próprio; só reprova no produto que exige não ter"
  }
  Qualificacoes {
    string id PK
    string leadId FK "UK com produtoId"
    string produtoId FK
    enum status "em_andamento, qualificado, desqualificado"
    string motivoDesqualificacao
    string[] requisitosSemContorno "A36, contornáveis que o lead disse não ter como contornar"
    string perfilCompradorId FK "persona do lead, definida pelo agente (A23, A31)"
    string[] categoriasElegiveis "A21, calculadas pelo DOMAIN"
    boolean enquadramentoAConfirmar "A21"
    enum[] sinaisInteresse "B9, prazo, recursos, motivacao, decisao, perguntas_comprador, visita"
    datetime dataMarcacaoInteresse "B9, preenchida enquanto o lead está marcado"
    enum saidaMarcacao "B9, curiosidade, compatibilidade"
    string tipologiaInteresse "A23, nome da planta (A29)"
    enum nivelIntencao "A23, alto, medio, baixo"
    json objecoes
    string valoriza "A23"
    string[] pontosVerificar "A23"
    string abordagemSugerida "A23"
    string resumo "A23"
    json extras "A23, camposHandoffExtras da persona"
    enum origem "agente, equipe, manual"
    string qualificadoPor FK "Users, quando equipe"
    string motivoManual
  }
```

A qualificação junta a compatibilidade, calculada pelo DOMAIN, com o interesse real, marcado pelo modelo com `marcarQualificado` (B9). `sinaisInteresse` guarda os últimos sinais da marcação e `dataMarcacaoInteresse` fica preenchida enquanto ela vale. Quando a marcação sai, por um dado novo que quebra a compatibilidade ou por sinal de curiosidade, a data é apagada, os sinais ficam e `saidaMarcacao` diz o motivo. Uma nova marcação pode usar os sinais guardados.

`usoPretendido` (A21) entra no enquadramento com a faixa de renda e as categorias do produto. Um requisito contornável que não bate deixa a qualificação em andamento; quando o lead diz que não tem como contornar, o agente o lista em `requisitosSemContorno` e o lead fica desqualificado no produto (A36). Os requisitos em `criteriosQualificacao.impeditivos` desqualificam na hora.

## Evals

Resultados das evals do agente ([plano, seção Evals](plano-desenvolvimento-fase-1.md#evals)). As evals gravam só no banco local de desenvolvimento, e em produção as tabelas ficam vazias. São tabelas globais, sem `tenantId`: a eval é do sistema, não de um cliente, e fica fora do escopo por `ctx`. O produto é guardado pelo nome do arquivo do catálogo, e não por FK, porque o agente roda num banco local das evals, com outros ids.

```mermaid
erDiagram
  ExecucoesEval ||--o{ ResultadosEval : ""

  ExecucoesEval {
    string id PK
    datetime iniciadaEm
    datetime terminadaEm "vazio enquanto roda ou se a execução caiu"
    string promptVersion "A14"
    string modelo "A15, modelo do agente"
    string modeloJuiz
    string commit
    string rodadaPor
    int repeticoes "padrão 3"
    int tokensEntrada "soma do agente em todos os casos"
    int tokensSaida "idem"
    int tokensCacheLido "idem"
    int tokensCacheGravado "idem"
    int tokensEntradaJuiz
    int tokensSaidaJuiz
  }
  ResultadosEval {
    string id PK
    string execucaoId FK
    string suite "regras_duras, qualificacao, agendamento, nucleo_agnostico..."
    string caso "nome do caso"
    string produto "arquivo do catálogo, por exemplo torre-bela-vista"
    int repeticao "1 a repeticoes"
    boolean passou "todas as verificações passaram"
    json conversa "mensagens do lead e do agente, com as tools e os resultados"
    json verificacoes "critério, tipo (regra ou juiz), passou, motivo do juiz"
    json estadoFinal "qualificação, visita e handoff no fim do caso"
    string erro "falha do runner, não do agente"
    int tokensEntrada
    int tokensSaida
    int tokensCacheLido
    int tokensCacheGravado
    int tokensEntradaJuiz
    int tokensSaidaJuiz
  }
```

## Índices únicos e restrições

Os índices únicos parciais ficam no `schema.prisma`, com `@@unique(..., where: { ... })` e a preview feature `partialIndexes` (Prisma 7.4 ou mais novo). Assim o Prisma os conhece e não gera `DROP INDEX` nas migrations seguintes. Só o trigger que torna Eventos somente de inserção fica em SQL escrito à mão.

| Tabela            | Restrição                                                              | Para quê                                                                                    |
| ----------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Turns             | Único parcial em `conversaId` onde status = `pendente`                 | No máximo um Turn pendente por conversa                                                     |
| Turns             | Único parcial em `conversaId` onde status = `rodando`                  | No máximo um Turn rodando por conversa                                                      |
| Mensagens         | Único parcial em `conversaId` onde status = `enviando`                 | Uma mensagem saindo por vez por conversa                                                    |
| Mensagens         | Único em `waMessageId`                                                 | Dedupe de evento repetido da Meta                                                           |
| Leads             | Únicos em `telefone` e em `bsuid`                                      | Um lead por telefone e por identificador da Meta                                            |
| Users             | Único em `email`                                                       | Uma pessoa por e-mail no login                                                              |
| Visitas           | Único parcial em (`leadId`, `produtoId`) onde status = `agendada` (A5) | Uma visita ativa por lead e produto                                                         |
| Qualificacoes     | Único em (`leadId`, `produtoId`)                                       | Upsert da qualificação                                                                      |
| EventosMeta       | Único em `eventId`                                                     | Um evento por atribuição, destino e nome                                                    |
| Conversas         | Único em (`leadId`, `waAccountId`)                                     | Uma conversa por lead e número                                                              |
| Conversas         | Único em `atribuicaoAtivaId`                                           | Uma atribuição ativa não é de duas conversas                                                |
| WaAccounts        | Único em `phoneNumberId`                                               | Um registro por número                                                                      |
| Templates         | Único em (`waAccountId`, `nome`, `idioma`)                             | Chave da sincronização com a Meta                                                           |
| Permissions       | Único em (`roleId`, `chave`)                                           | Uma permissão não se repete no papel                                                        |
| TenantUsers       | Único em (`userId`, `tenantId`)                                        | Um papel por usuário em cada tenant                                                         |
| Roles             | Único em (`tenantId`, `nome`)                                          | Nome de papel sem repetição no cliente                                                      |
| Roles             | Único parcial em `tenantId` onde `administrador` (B11)                 | Um papel administrador por cliente                                                          |
| Convites          | Único parcial em (`tenantId`, `email`) onde status = `pendente` (B10)  | Um convite em aberto por e-mail em cada cliente, sem um cliente bloquear o outro            |
| Convites          | Único em `tokenHash`, índices em (`tenantId`, `status`) e em `email`   | Achar o convite pelo token e listar os de um cliente                                        |
| Sessoes           | Único em `token`, índice em `userId`                                   | Achar a sessão pelo cookie e encerrar as de um usuário                                      |
| Contas            | Único em (`provedorId`, `contaId`), índice em `userId`                 | Uma conta de e-mail e senha por usuário                                                     |
| LimitesTaxa       | Único em `chave`                                                       | Um contador por IP e rota                                                                   |
| Produtos          | Únicos em `codigo` e em `codigoAnuncio`                                | Chave do import (C7) e o produto no nome da campanha (A41)                                  |
| AnunciosMeta      | Único em `sourceId`                                                    | Um anúncio por id do referral                                                               |
| PerfisComprador   | Único em (`produtoId`, `codigoAnuncio`)                                | A persona no nome do anúncio aponta para uma só persona do produto (A41)                    |
| PerfisComprador   | Único em (`produtoId`, `codigo`)                                       | O código é o valor do enum de `definirPerfilComprador`, e se repete entre produtos (A19)    |
| PerfisComprador   | Único em (`produtoId`, `id`)                                           | FK composta de AnunciosMeta e Qualificacoes: a persona é sempre do mesmo produto (A20, A23) |
| PerfisComprador   | Único parcial em `produtoId` onde `padrao` = true (A19)                | Uma persona padrão por produto                                                              |
| Tipologias        | Único em (`produtoId`, `id`)                                           | FK composta de NotasProduto                                                                 |
| Tipologias        | Único em (`produtoId`, `codigo`)                                       | Chave do import: uma tipologia por planta, área e categoria (A29)                           |
| CategoriasUnidade | Único em (`produtoId`, `codigo`)                                       | Referência de `categoriasElegiveis` (A19)                                                   |
| CategoriasUnidade | Único em (`produtoId`, `id`)                                           | FK composta de Tipologias: a categoria é sempre do mesmo produto (A29)                      |
| PoliticasProduto  | Único em (`produtoId`, `tipo`)                                         | Uma política de cada tipo por produto (A19)                                                 |
| AcessosLead       | Índice em (`tenantId`, `leadId`)                                       | Escopo de dados por tenant                                                                  |
| DadosLead         | Único em `leadId`                                                      | Uma linha por lead                                                                          |
| ResultadosEval    | Único em (`execucaoId`, `suite`, `caso`, `produto`, `repeticao`)       | Um resultado por caso, produto e repetição em cada execução                                 |
