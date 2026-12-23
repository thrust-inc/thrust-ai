# Portão de triagem e eventos na conversa real (A46, A47, A48)

> **Substituído em 22/12/2026.** O portão de triagem saiu com os [modelos de atendimento](modelos-de-atendimento.md): as duas perguntas fixas viraram os primeiros objetivos da definição, feitos pelo agente. O código do portão e do verificador foi removido. Desde a etapa do painel e dos indicadores, a Triagem classifica as conversas pela última mensagem do lead, e o botão de liberar para o agente saiu. As colunas e os enums do portão foram removidos do banco em 23/12/2026; o que o lead respondeu a ele continua nas mensagens da conversa. Este documento fica como registro.

Spec de três mudanças, em duas entregas:

| Entrega | Mudança |
| --- | --- |
| 1 | **A47.** O `LeadSubmitted` e o `ViewContent` deixam de sair na primeira mensagem e passam a sair quando a conversa vira real. |
| 1 | **A48.** A aba Conversas passa a mostrar só as conversas reais. As outras ficam numa aba nova, **Triagem**. |
| 2 | **A46.** Um portão antes do agente. Ele faz duas perguntas fixas, que o lead responde digitando, e só depois o agente entra. |

O motivo é o mesmo da A45. Nas campanhas click-to-WhatsApp de teste, a maior parte das conversas é de quem mandou a mensagem pronta do anúncio, um cumprimento ou texto sem sentido e sumiu. Hoje cada uma dessas conversas custa um turno do agente, com o prompt inteiro. Ela também gera um `LeadSubmitted`, então o sinal que vai à Meta é o mesmo de "mandou mensagem", e a otimização por ele não filtra nada.

**Por que nesta ordem.** A A47 e a A48 funcionam só com a marca que o agente já grava (A45) e melhoram o sinal da Meta sem pedir nada a mais ao lead. O período entre as duas entregas dá a base de comparação do portão. Se tudo entrasse junto, a mudança na otimização da Meta e o efeito do portão se misturariam nos números.

## Decisões tomadas

- **São duas perguntas, primeiro a do produto e depois o nome.** A primeira mensagem é do lead, quase sempre um pedido de informações, e a pergunta do produto continua esse assunto. O objetivo é só conversar com quem quer conversar. Desistir na pergunta do nome faz parte do filtro, e não é uma perda a evitar.
- **Pergunta concreta abre o portão**, na primeira mensagem e nas duas etapas. Quem escreve "quanto é a entrada?" passa para o agente, que responde e pede o que falta. O portão abre sem marcar a conversa como real, e o agente julga pela A45.
- **Interesse genérico não é pergunta concreta.** "Tenho interesse" e "queria saber mais" recebem a pergunta do produto.
- **Pedido de atendente, reclamação ou pedido para parar abre o portão**, também sem a marca.
- **Todos passam pelo mesmo filtro.** Quem chega sem anúncio, ou por um anúncio sem produto vinculado, recebe a pergunta geral.
- **A mensagem pronta é lida do anúncio**, na sincronização. Se a Meta não devolver o texto, ela é cadastrada por produto.
- **Quem para no portão não recebe nudge.** A regra da A45 vale sem mudança.
- **Uma pergunta por produto.** A pergunta por anúncio, escrita por modelo, fica para depois, com revisão da equipe antes do uso.
- **Nenhuma pergunta do portão fica no código.** Elas ficam no banco, por produto e por número.
- **A aba se chama "Triagem"** e já nasce com paginação.

## Definição de conversa real

`Conversas.conversaReal` continua sendo a marca da A45, e o nudge continua lendo essa marca. Entra `Conversas.dataConversaReal`, o **primeiro** momento em que ela ficou verdadeira. Os eventos e as abas usam a data.

A marca fica verdadeira em três momentos:

1. **No `responder`**, quando o agente diz que a conversa é real (A45).
2. **Na qualificação ou na visita agendada.** Quem qualificou ou agendou conversou de fato.
3. **Na abertura do portão**, só quando o lead respondeu às duas perguntas (entrega 2).

O portão que abre por qualquer outro caminho (pergunta concreta, outro pedido, falha do verificador, ação da equipe) abre **sem** a marca, e o agente julga no `responder`.

Os três momentos passam por uma função só do DOMAIN, `marcarConversaReal`, que na mesma transação:

- grava `conversaReal = true`;
- grava `dataConversaReal`, se estiver vazia;
- grava em `turnoConversaReal` o turno que marcou;
- grava o evento `conversa_real` da atribuição ativa, se houver atribuição.

A data é gravada também na conversa sem anúncio. Por isso ela não pode ficar dentro de `registrarEventoMeta`, que termina cedo quando não há atribuição.

**O `false` do agente.** O `responder` ignora `conversaReal: false` quando o turno atual é o de `turnoConversaReal`. A data não serve para isso, porque guarda só a primeira vez. Sem isso, ele apagaria a marca que o portão ou a qualificação acabou de gravar. A partir do turno seguinte, o `false` vale como na A45: a marca volta a falso e o nudge para. O evento que já saiu não é desfeito, e a conversa continua na aba Conversas.

---

# Entrega 1

## A47. Eventos no momento da conversa real

O momento `primeira_mensagem` de `MOMENTOS_META` passa a se chamar `conversa_real`, com os mesmos nomes: `LeadSubmitted` no destino mensagens e `ViewContent` no offline. O offline segue o mesmo momento do de mensagens em todos os casos.

O evento é gravado em dois lugares:

1. **Em `marcarConversaReal`**, quando a conversa vira real.
2. **Em `atribuirAnuncio`**, quando chega um anúncio novo numa conversa que já tem `dataConversaReal`. Sem esse caso, o segundo clique de quem já conversou ficaria sem `LeadSubmitted`.

Fora do caso 2, `atribuirAnuncio` deixa de gravar o evento.

Continua um evento por atribuição: o `eventId` é `{atribuicao}:LeadSubmitted` e `{atribuicao}:offline:ViewContent`. A conversa antiga que já mandou o evento na primeira mensagem não manda outro quando vira real, porque o banco guarda o nome do evento, e não o momento.

**Ordem dos eventos.** O agente pode registrar a qualificação antes do `responder`, no mesmo turno. A qualificação e o agendamento chamam `marcarConversaReal` antes de gravar o próprio evento, então o `LeadSubmitted` é sempre gravado antes do `QualifiedLead` e do `InitiateCheckout`.

**Efeito na Meta.** O volume de `LeadSubmitted` vai cair. Esse é o objetivo, mas um conjunto de anúncios que otimize por ele pode voltar à fase de aprendizado. Avisar o growth antes faz parte do deploy.

## A48. Aba Conversas e aba Triagem

> A aba Triagem virou um grupo da aba Conversas, no pé da lista e fechado por padrão. A divisão entre as duas, descrita abaixo, é a mesma. Mudou só o lugar, e o grupo mostra quantas conversas tem.

**Conversas** mostra a conversa que atende a pelo menos uma destas condições:

- tem `dataConversaReal`;
- já passou pela equipe, mesmo que tenha voltado para o agente;
- tem visita, em qualquer status.

Para a segunda condição entra `Conversas.dataPrimeiraPassagem`, gravada na primeira vez em que a equipe assume ou em que o agente transfere. Olhar só para o status `com_humano` faria a conversa sumir da aba quando a equipe a devolvesse ao agente.

**Triagem** é a primeira aba do Atendimento, antes de Conversas, e mostra todas as outras:

- A lista e a conversa abrem com os mesmos componentes da aba Conversas, e vale o mesmo filtro por tenant.
- A ordem é da mais recente para a mais antiga. A lista tem paginação: a Triagem concentra o volume, e o limite atual de 200 conversas esconderia as demais.
- A equipe pode assumir a conversa, como hoje, e ela passa para a aba Conversas.
- Não há aviso nem número na aba. Uma conversa na Triagem nunca espera a equipe.

A conversa que vira real sai da Triagem e entra em Conversas na leitura seguinte da lista.

### Migration

A migration preenche as datas das conversas que já existem. Ela não cria evento e não muda `conversaReal`, para não liberar nudge.

- **`dataConversaReal`:** a data mais antiga entre a criação dos `DadosLead`, a da primeira qualificação do lead e a da primeira visita da conversa. Se não há nenhuma e `conversaReal` já é verdadeira, vale o `updatedAt` da conversa. Nos outros casos, fica vazia.
- **`dataPrimeiraPassagem`:** a data do primeiro evento `handoff` ou `conversa_assumida`. Sem evento, e com a conversa em `com_humano`, vale o `updatedAt`.

As conversas antigas sem nenhuma das datas e sem visita vão para a Triagem, onde continuam visíveis.

---

# Entrega 2

## A46. Portão de triagem

### Quando o portão vale

A etapa fica em `Conversas.etapaPortao`: `pendente`, `pergunta`, `nome` ou `aberto`. A conversa nasce `pendente`, e o primeiro turno de mensagem do lead decide. A chave que vale depende de a conversa ter produto ativo:

| A conversa | Passa pelo portão se | Pergunta 1 |
| --- | --- | --- |
| Tem produto ativo | `Produtos.portao` está ligado | A do produto |
| Não tem: chegou sem anúncio, ou por anúncio sem produto vinculado | `WaAccounts.portao`, a chave do número, está ligada | A geral |

Se o portão não vale, a etapa vira `aberto` e a conversa segue como hoje. A decisão sai no turno, e não na ENTRADA, para dar à busca do anúncio (A41) o tempo do debounce. Se a busca terminar depois disso, o lead recebe a pergunta geral, e a resposta dele continua valendo quando o produto chega.

A conversa é uma só por lead e número, então o portão acontece uma vez: depois de `aberto`, ele não volta, nem com um anúncio novo. Desligar a chave não muda a conversa que já está no meio do portão.

**Anúncio novo no meio do portão.** A etapa volta para `pendente`, com a contagem zerada, e o turno decide de novo com o produto atual. O nome que o lead já disse continua valendo. A resposta à pergunta do produto só continua valendo se o produto é o mesmo. O portão pergunta o que falta. Sem isso, o lead receberia uma reformulação solta, talvez sobre outro produto.

### Fluxo

```
mensagem do lead (depois do debounce)
  └─ etapa aberto? ── sim ──> agente, como hoje
        └─ não: regras primeiro, e o verificador só quando elas não decidem
              ├─ primeira mensagem (etapa pendente)
              │    ├─ vazia ou sem nada de concreto ──> envia a pergunta 1 (produto), etapa = pergunta
              │    ├─ já responde a algo ──> grava e pergunta só o que falta
              │    └─ pergunta concreta ou outro pedido ──> abre sem a marca, agente
              ├─ etapa pergunta
              │    ├─ respondeu ──> grava a resposta, envia a pergunta 2 (nome), etapa = nome
              │    ├─ pergunta concreta ou outro pedido ──> abre sem a marca, agente
              │    └─ não respondeu ──> 1ª vez: reformula. Depois: silêncio
              └─ etapa nome
                   ├─ respondeu ──> grava o nome, abre COM a marca, agente
                   ├─ pergunta concreta ou outro pedido ──> abre sem a marca, agente
                   └─ não respondeu ──> 1ª vez: reformula. Depois: silêncio
```

**O que já foi dito não é perguntado.** Se o lead se apresenta antes da hora ("oi, sou a Marina" ou "moro de aluguel, meu nome é Marina"), o nome é gravado e a pergunta 2 não sai. Com as duas respostas, o portão abre com a marca, em qualquer etapa.

**Tentativas.** `Conversas.tentativasPortao` conta as vezes em que o lead não respondeu na etapa atual, até 2. Na primeira, o portão reformula. Na segunda, fica em silêncio, e continua assim nas mensagens seguintes que também não respondem. Toda mensagem nova ainda é avaliada: se o lead responder ou fizer uma pergunta concreta, ele segue. A contagem só zera quando a etapa muda. Se zerasse a cada retorno, reformular e silenciar se repetiria sem fim.

### Mensagem vazia

Estas mensagens contam como vazias por regra, sem chamar o verificador:

- saudação da lista, risada, emoji, texto sem letras;
- figurinha, reação, vídeo, documento e contato, que o agente também não lê;
- a mensagem pronta do anúncio, sem alteração do lead.

A regra roda em cada mensagem do turno. Com "oi" e "quanto é a entrada?" no mesmo turno, a primeira sai e só a segunda vai ao verificador.

**A mensagem pronta vem do próprio anúncio.** O growth define esse texto no modelo de conversa do anúncio. Hoje é "Olá! Posso ter mais informações sobre isso?", e o lead pode alterá-lo antes de enviar. A sincronização (A41) passa a ler o texto e a gravá-lo em `AnunciosMeta.mensagemPronta`. Esse campo acompanha a Meta a cada leitura, e não só quando está em branco, porque o growth pode trocar o modelo. A comparação ignora caixa, acento e pontuação.

A Meta devolve a configuração da conversa no campo `page_welcome_message`, o que já foi testado. O cadastro por produto fica como reserva, para o anúncio que vier sem o texto. Nem todo anúncio tem mensagem pronta: o testado abre um formulário do WhatsApp (`whatsapp_flow`), e nele o campo fica vazio.

O portão não depende dessa leitura para funcionar. Sem ela, ou quando o lead altera o texto, a mensagem vai ao verificador, e o interesse genérico recebe a pergunta do produto do mesmo jeito. A leitura economiza essa chamada e cobre a mensagem pronta em forma de pergunta concreta ("Qual o valor?"), que sem ela abriria o portão.

### O que cada primeira mensagem recebe

| O lead manda | Resultado |
| --- | --- |
| "Olá! Posso ter mais informações sobre isso?" | Pergunta do produto |
| "Queria saber mais", "tenho interesse" | Pergunta do produto |
| "Oi, sou a Marina, queria mais informações" | Grava o nome e envia a pergunta do produto |
| "Moro de aluguel e quero sair" | Grava a resposta e pergunta o nome |
| "Olá! Posso ter mais informações sobre isso? Quanto é a entrada?" | Abre o portão, e o agente responde |
| "Quero falar com um atendente" | Abre o portão, e o agente atende |

### Onde roda

Dentro de `rodarAgente`, depois da leitura das mídias e antes da Moderation e do contexto:

1. **Controle**, sem mudança: opt-out, conversa com a equipe e limite por conversa vêm antes do portão.
2. **Leitura das mídias**, como hoje. Áudio e imagem entram no portão como texto. Mídia que não abre recebe o fallback atual e não conta como tentativa.
3. **Portão**, só em turno `mensagem_lead`. As regras ficam no DOMAIN, e a chamada ao verificador, no pacote `agent`.
4. **Agente**, se o portão está aberto ou acabou de abrir.

O resultado é gravado pelo DOMAIN numa transação só, com o dono do turno conferido: etapa, tentativas, respostas, mensagem ao lead, evento de auditoria e fim do turno. Assim, um turno repetido depois de uma queda não manda a mesma pergunta duas vezes.

**Mensagem nova durante o turno.** Antes de enviar, o portão faz a mesma checagem do `responder`: se o lead escreveu depois do início do turno, este é substituído, e o seguinte decide. Para não perder o que o lead disse no turno substituído, o portão avalia todas as mensagens dele desde a última mensagem nossa, mais as do turno atual.

**Indicador de digitação.** Hoje o "digitando" sai antes de `rodarAgente`. Na conversa que está no portão, ele passa a sair só depois da decisão, quando vai haver mensagem ou o agente vai rodar. O turno que termina em silêncio não mostra nada ao lead (A3).

**Auditoria.** Em `Eventos`: `portao_pergunta_enviada`, `portao_reformulada`, `portao_silencio`, `portao_aberto` e `portao_verificador_falhou`, com a etapa e o motivo.

### As perguntas

As mensagens do portão saem com origem `sistema`, dentro da janela, sem template. Os textos entram em `docs/textos-fixos.md`, no tom padrão do núcleo: cordial, direto, sem emoji.

**Pergunta 1, a do produto.** A conversa com produto ativo recebe `Produtos.perguntaPortao`. A conversa sem produto recebe `WaAccounts.perguntaPortao`, a pergunta geral do número. As duas ficam no banco, e o portão só pode ser ligado com a pergunta preenchida. O texto enviado fica em `Conversas.perguntaPortao`, vazio se o portão abriu antes de perguntar, porque o verificador e o agente precisam saber o que foi perguntado. Depois de dois-pontos, a pergunta começa com minúscula.

> Oi! Aqui é o atendimento do {{produto}}. Para eu te ajudar do jeito certo, me conta: {{pergunta}}

Sem produto, a mensagem não cita nome:

> Oi! Para eu te ajudar do jeito certo, me conta: {{pergunta}}

Quando o nome já é conhecido, a saudação passa a ser "Oi, {{nome}}!".

Reformulação:

> Só para eu entender o que você procura: {{pergunta}}

**Pergunta 2, o nome.** Quando `nomePerfil` parece nome (só letras, até 3 palavras):

> Entendi! Posso te chamar de {{nomePerfil}}? Se preferir outro nome, é só me dizer.

Usa só o primeiro nome, com a inicial maiúscula ("MARINA SOUZA" vira "Marina"). O nome oferecido fica em `Conversas.nomeOferecidoPortao`, porque o lead pode trocar o nome do perfil antes de responder "sim".

Quando `nomePerfil` está vazio ou não parece nome ("🏠", "Vendas 2", "~"):

> Entendi! E como posso te chamar?

Reformulação:

> Só para eu saber como falar com você: qual nome você prefere que eu use?

Perguntas propostas, a validar com o growth. Nenhuma pergunta renda: é a que mais afasta no começo da conversa, e o agente já a faz depois, pela `regraRenda` da persona.

| Onde | Pergunta | O que alimenta |
| --- | --- | --- |
| Geral, para a conversa sem produto | Você está procurando um imóvel para morar ou para investir? | Separa o Investidor das outras personas |
| Joy Lapa | Hoje você mora de aluguel, com a família ou já tem imóvel próprio? | `moradiaAtual` e `primeiroImovel`, que as quatro personas têm em `descobrirAntesDoConvite` ou `perguntasComplementares` |
| Torre Bela Vista | Você está procurando um apartamento para morar ou para investir? | Escolha entre Investidor e as personas de moradia |

A resposta não grava `DadosLead`. Ela vai para o agente como texto, com a pergunta, e ele registra o que entender pelas tools de sempre. O portão só julga se a mensagem responde.

### Como o nome é lido

Só dois casos são decididos por regra, e a mensagem inteira precisa casar. Com mais de uma palavra, o X precisa vir com as iniciais maiúsculas: é o que separa "Maria Clara" de "Ju por favor", que vai ao verificador.

- **Confirmação curta** ("sim", "pode", "pode ser", "claro", "isso", "ok", "👍"), quando um nome foi oferecido: vale o nome oferecido.
- **"Me chama de X" ou "meu nome é X"**, com X de 1 a 3 palavras só com letras: vale X.

O resto vai ao verificador, inclusive a palavra solta. Uma regra do tipo "uma ou duas palavras são o nome" faria o agente chamar de Valor quem escreveu "valor", e "sou de Osasco" viraria nome com o padrão "sou X". Nenhuma lista de exclusão cobre todos os casos.

O nome que o verificador devolve só vale se tem de 1 a 3 palavras, só letras, e se aparece no que o lead escreveu ou é o nome oferecido. Fora disso, conta como não respondeu. Essa conferência também impede que um texto qualquer do lead volte para ele como nome. Na etapa do nome, um nome que venha junto de `nao_respondeu` é leitura contraditória e não vale.

### O verificador

É uma chamada curta, com modelo próprio (`OPENAI_MODEL_PORTAO`, padrão `gpt-6.1-terra`), com um prompt de poucas linhas, sem catálogo nem histórico. A resposta à pergunta do produto sempre passa por ele, exceto a mensagem vazia.

Recebe a etapa, a pergunta enviada, o nome oferecido e as mensagens do lead. Devolve JSON com schema:

```json
{ "resultado": "respondeu | pergunta_concreta | outro_pedido | nao_respondeu", "respondeuTambem": false, "nome": "Ju" }
```

| Resultado | Quando | Exemplos |
| --- | --- | --- |
| `respondeu` | Responde à pergunta, mesmo de forma curta ou torta | "moro com minha mãe", "investir talvez" |
| `pergunta_concreta` | Pergunta algo específico do imóvel ou da compra: preço, entrada, localização, planta, financiamento, visita | "quanto é a entrada?", "aceita FGTS?" |
| `outro_pedido` | Pede algo do atendimento que o portão não resolve | quer falar com uma pessoa, reclama, pede para não receber mensagens, fala de uma visita |
| `nao_respondeu` | O resto | interesse genérico ("queria saber mais"), cumprimento, texto sem sentido, assunto fora do atendimento |

Sem o `outro_pedido`, quem reclama ou pede um atendente ouviria a mesma pergunta de novo e depois ficaria em silêncio.

O campo `nome` vem preenchido sempre que o lead se apresenta, em qualquer etapa e com qualquer resultado.

**Na primeira mensagem** ainda não há pergunta enviada. O verificador recebe a etapa `pendente` e a pergunta do produto que seria feita, e `respondeu` quer dizer que o lead já a respondeu por conta própria ("moro de aluguel e quero sair"). A precedência é a da etapa pergunta. O que não responde, não é pergunta concreta nem outro pedido recebe a pergunta 1 e não conta como tentativa.

**Mais de uma coisa na mesma mensagem:**

- `outro_pedido` vale sobre todos os outros.
- Na etapa pergunta, `pergunta_concreta` vale sobre `respondeu`. Em "moro de aluguel, quanto é a entrada?", a resposta é gravada e o portão abre sem a marca. O agente responde e pede o nome.
- Na etapa nome, `respondeu` vale sobre `pergunta_concreta`. Em "Marina, quanto custa?", as duas perguntas estão respondidas: o portão abre com a marca, e o agente lê a mensagem inteira.

Para o primeiro caso, o verificador devolve também `respondeuTambem`, verdadeiro quando a mensagem responde à pergunta além de trazer outra coisa.

**Falha.** O verificador tem prazo de 8 s, sem nova tentativa, porque o turno inteiro tem 55 s e o agente ainda pode rodar nele. Se falhar ou passar do prazo, o portão abre sem a marca e grava `portao_verificador_falhou`. O erro vai a favor do lead e não vira evento na Meta.

**Modelo, pelas evals de 14/12/2026.** Os dois acertaram as 148 leituras (74 casos, duas vezes cada), com a instrução ajustada a partir destes mesmos casos: o número diz que eles estão cobertos, e não o acerto que se verá em produção. A diferença é a demora, e a chamada que passa do prazo abre o portão:

| Modelo | Mediana | Maior | Acima de 8 s |
| --- | --- | --- | --- |
| `gpt-6-luna` | 7,1 s | 42,7 s | 30 de 148 |
| `gpt-6.1-terra`, o do agente | 1,8 s | 4,4 s | 0 de 148 |

A demora do `gpt-6-luna` variou muito ao longo do dia, por isso o verificador ficou com o `gpt-6.1-terra`: o `gpt-6-luna` respondeu em cerca de 1 s numa medição curta e em cerca de 7 s em outra, com uma chamada a cada 10 s. O verificador roda sem raciocínio, que só aumentava a demora. O modelo fica em `OPENAI_MODEL_PORTAO`.

### O que o agente recebe

O contexto do turno ganha o bloco `triagem`, com o nome preferido, a pergunta do produto, a resposta e o motivo da abertura. O que o lead não respondeu vai vazio.

O núcleo passa a dizer:

- O que está preenchido em `triagem` já foi respondido: não perguntar de novo.
- Na primeira resposta, usar o nome e conduzir a partir do que o lead contou, sem repetir a frase dele.
- Se o lead abriu com uma pergunta, responder primeiro e pedir o nome na mesma mensagem, se ele faltar.
- As perguntas do portão aparecem no histórico como `[aviso automático]` e fazem parte do atendimento.

A regra atual de abertura continua valendo para a conversa sem `triagem`.

O nome fica em `Leads.nomePreferido`. O `nomeCompleto` continua sendo só o que `agendarVisita` grava, porque os templates de visita e a equipe dependem dele. No painel, o nome do lead passa a ser o completo, depois o preferido e depois o do perfil.

### Equipe e portão

- **Assumir** abre o portão, sem a marca. Sem isso, o lead que a equipe atendeu e devolveu ao agente voltaria a ouvir as perguntas do portão.
- **Liberar para o agente** é uma ação nova da Triagem, para quando o verificador errou. Abre o portão sem a marca e grava a auditoria com ator humano. Permissão: `conversas.assumir`.
  - Se a última mensagem é do lead e a janela de 24 h está aberta, cria na hora um turno `mensagem_lead`, e o agente responde. Se a conversa já tem um turno pendente ou rodando, não cria outro (A2).
  - Se a última mensagem é nossa, o agente entra na próxima mensagem do lead.
  - Se a janela está fechada, a tela avisa que o agente só responde quando o lead escrever.

### O que a Triagem ganha

A aba passa a mostrar o estado e a filtrar por ele. Os estados saem só das colunas da conversa, para o filtro rodar no banco, e cobrem todas as conversas da aba:

| Estado | Condição |
| --- | --- |
| Chegou agora | Etapa `pendente`. Inclui quem voltou por um anúncio novo e quem só reagiu a uma mensagem, o que não gera turno |
| Aguardando resposta | Etapa `pergunta`, com menos de 2 tentativas |
| Aguardando nome | Etapa `nome`, com menos de 2 tentativas |
| Parou | Etapa `pergunta` ou `nome`, com 2 tentativas |
| Sem conversa | Etapa `aberto`, e o agente não marcou como real |

**Indicadores do dia.** Entram "na triagem hoje" e "passaram pelo portão hoje", que não conta a liberação da equipe nem a falha do verificador. A primeira resposta e a taxa de resposta deixam de contar mensagens de origem `sistema` e as conversas ainda no portão. Na conversa que passou pelo portão, o tempo conta da mensagem que o abriu. Sem isso, a pergunta automática derrubaria o tempo de resposta sem ninguém ter atendido melhor.

### Chaves

Para ligar:

```sql
UPDATE "Produtos" SET portao = true WHERE codigo = 'joy_lapa';
UPDATE "WaAccounts" SET portao = true, "perguntaPortao" = 'Você está procurando um imóvel para morar ou para investir?' WHERE "phoneNumberId" = '<número>';
```

O banco recusa a chave ligada sem a pergunta. `Produtos.portao` e `WaAccounts.portao` começam desligadas e são ligadas no banco, uma a uma. A do produto não entra no arquivo do catálogo, para a importação não a mudar. `Produtos.perguntaPortao` entra no arquivo e não é exigida para o produto ser completo, só para ligar o portão.

Antes de ligar: pergunta validada com o growth e evals do verificador revisadas.

### Como medir

**Antes de implementar**, tirar da `Turns` quantos tokens gastam hoje as conversas que não viram reais. É o ganho máximo do portão em custo.

**Com o portão ligado**, comparar com o período da entrega 1, no mesmo produto e separando as conversas sem produto, sempre por conversa iniciada:

- taxa de qualificação;
- taxa de visita agendada;
- tokens do agente e do verificador.

A **taxa de conversa real não serve** para essa comparação, porque o critério muda: sem o portão quem julga é o agente, e com ele basta responder às duas perguntas. A taxa de passagem por etapa mostra onde os leads param. A queda na etapa do nome é esperada. O sinal de problema é cair o número de qualificados ou de visitas por conversa iniciada.

Os tokens do verificador ficam em colunas próprias da `Turns`. A tabela guarda um modelo só por turno, e no turno em que o portão abre rodam dois, com preços diferentes.

---

## O que muda em outros documentos

**Entrega 1**

- **`docs/plan/schema-fase-1.md`:** `Conversas.dataConversaReal`, `Conversas.turnoConversaReal` e `Conversas.dataPrimeiraPassagem`.
- **`docs/plan/plano-desenvolvimento-fase-1.md`:** A47 e A48 na tabela de lacunas, e a A43 e a A44 atualizadas: o `LeadSubmitted` e o `ViewContent` deixam de sair na primeira mensagem.

**Entrega 2**

- **`docs/plan/schema-fase-1.md`:**
  - `Conversas`: `etapaPortao`, `tentativasPortao`, `nomeOferecidoPortao`, `perguntaPortao`, `respostaPortao`, `motivoAberturaPortao`, `dataAberturaPortao`. A migration põe `aberto` nas conversas que já existem.
  - `Leads`: `nomePreferido`.
  - `Produtos`: `portao`, `perguntaPortao`, `mensagensProntas`.
  - `WaAccounts`: `portao`, `perguntaPortao`.
  - `AnunciosMeta`: `mensagemPronta`.
  - `Turns`: `tokensPortaoEntrada`, `tokensPortaoSaida`, `modeloPortao`.
- **`docs/textos-fixos.md`:** a pergunta 1, as duas versões da pergunta 2, as reformulações e a versão sem produto. As perguntas em si ficam no banco.
- **`packages/agent/prompts/nucleo.md`:** o bloco `triagem` e a abertura condicionada a ele.
- **`docs/staging.md` e `.env.example`:** `OPENAI_MODEL_PORTAO`.
- **`docs/plan/plano-desenvolvimento-fase-1.md`:** A46 na tabela de lacunas.

## Testes primeiro

**Entrega 1**

- [x] Eventos: nenhum `LeadSubmitted` ou `ViewContent` na primeira mensagem. Os dois saem quando a conversa vira real e no anúncio novo de conversa que já era real.
- [x] Um evento por atribuição: marca que volta a falso e fica verdadeira de novo não grava outro, nem a conversa antiga que já tinha mandado o evento na primeira mensagem.
- [x] Qualificação e visita antes do `responder`: o `conversa_real` é gravado antes, e o `false` do `responder` no mesmo turno não apaga a marca. No turno seguinte, apaga. Vale também quando a marca já tinha voltado a falso antes da qualificação.
- [x] Conversa sem anúncio: grava `dataConversaReal` e nenhum evento.
- [x] Listas: Conversas e Triagem dividem as conversas sem sobra nem repetição. Conversa assumida e devolvida continua em Conversas. A Triagem tem páginas de 50.
- [x] Migration: cada origem das duas datas, sem criar evento nem mudar `conversaReal`.

**Entrega 2**

- [x] Quando vale: chave do produto e chave do número, ligadas e desligadas, conversa sem anúncio, anúncio sem produto, produto que chega no meio do portão e conversa que já existia. Turno de nudge ou de visita não passa pelo portão.
- [x] Caminho completo, com o verificador falso: pergunta do produto sem chamar o agente, resposta gravada, pergunta do nome, nome gravado, e então marca, evento e agente no mesmo turno.
- [x] Mensagem vazia: cada tipo da lista, a mensagem pronta lida do anúncio e a vazia junto com uma pergunta concreta. Nenhuma vazia chama o verificador.
- [x] Primeira mensagem: cada linha da tabela "O que cada primeira mensagem recebe", com e sem a mensagem pronta lida do anúncio.
- [x] Sincronização: grava a mensagem pronta, acompanha a troca do modelo e segue sem erro quando o anúncio não a traz.
- [x] Nome: confirmação com e sem nome oferecido, perfil trocado antes do "sim", "me chama de X". Nome dito na primeira mensagem ou junto da resposta do produto não é perguntado. "Valor" e "onde fica" vão ao verificador. Nome que o lead não escreveu é recusado.
- [x] Pergunta concreta, outro pedido e falha ou atraso do verificador abrem sem a marca e sem evento na Meta.
- [x] Mais de uma coisa na mesma mensagem, nas duas etapas.
- [x] Tentativas: reformula uma vez, silencia, continua em silêncio e avança quando o lead responde. O turno em silêncio não mostra "digitando".
- [x] Anúncio novo no meio do portão: decide de novo com o produto atual, não repete a pergunta do nome a quem já respondeu e só repete a do produto se ele mudou.
- [x] Mensagem nova durante o turno: nada do que o lead disse se perde. Turno repetido depois de uma queda não repete a pergunta.
- [x] Opt-out, limite por conversa e mídia que não abre vêm antes do portão.
- [x] Equipe: assumir e devolver não volta ao portão. Liberar nos três casos (última mensagem do lead, última nossa, janela fechada), com a permissão exigida.
- [x] Painel: os cinco estados cobrem a Triagem, e os indicadores ignoram as mensagens do portão.

**Evals da entrega 2**

- [ ] Trocar parte dos casos do verificador por mensagens de produção, sem dados pessoais. Os de hoje foram escritos para a spec.
- [x] Verificador, com o modelo real, nos quatro resultados, na primeira mensagem e nas duas etapas. Inclui a mensagem pronta atual, variações dela e ela seguida de uma pergunta concreta. O erro mais caro é classificar como `nao_respondeu` quem respondeu ou pediu algo, porque esse lead acaba em silêncio.
- [x] Agente com o bloco `triagem`: não pede o nome de novo, não pergunta nem contradiz o que o lead já disse e, quando o lead abriu com uma pergunta, responde antes de pedir o que falta.
- [x] Os casos que já existem rodam com o portão desligado.
