# Plano: modelos de atendimento

O atendimento passa a ser conduzido pelo DOMAIN a partir de uma definição por público, o modelo de atendimento. O primeiro é o MCMV, usado pelo Joy Lapa. A origem é o [Blueprint de conversão](https://claude.ai/artifact/Vyzc6YoRJYiQwPDVa1zybB), versão 8, do diretor comercial.

Este plano substitui o [portão de triagem](portao-triagem.md) e, no [plano da Fase 1](plano-desenvolvimento-fase-1.md), a seção "Núcleo, produto e persona" e as lacunas que tratam de persona, sinais de interesse e agendamento pelo agente. Esses documentos são atualizados quando a etapa que os afeta for entregue.

## Por que mudar

Hoje o modelo de IA decide o próximo passo da conversa, a partir de um prompt único de conduta, e o DOMAIN só recusa o que não pode. Isso trouxe dois problemas:

- **O agente dá voltas.** O núcleo manda deixar a renda para o fim, tentar perguntas mais leves antes e não explicar por que pergunta. Para o público do MCMV é o contrário do que se quer: pouca informação, rápido, para marcar a visita ou passar ao especialista.
- **A conduta não varia por público.** Cada público novo pediria reescrever o núcleo ou empilhar exceções sobre ele.

## O que o comercial pediu

- As perguntas seguem a ordem do blueprint, ou o mais perto dela possível.
- O agente pergunta com naturalidade, não como formulário. As falas do blueprint são exemplos de tom, não textos literais.
- Quando o lead sai do roteiro, o agente responde com cordialidade e conduz de volta.
- Quem não se encaixa nas regras vai para o especialista, em vez de ser dispensado pelo agente.

## Arquitetura

```
Núcleo (curto)              vale para todo atendimento
Modelo de atendimento       uma definição por público: MCMV é a primeira
Produto (catálogo)          os dados de cada empreendimento
```

| Decisão | Quem toma |
| --- | --- |
| Qual é o próximo objetivo da conversa | DOMAIN, pela ordem da definição |
| Como perguntar, como responder a uma dúvida, como voltar ao roteiro | Modelo de IA |
| Quem vai para o especialista e por quê | DOMAIN, pelas passagens da definição |
| O que o agente pode fazer em cada momento | DOMAIN, pelas ferramentas liberadas |
| O que é verdade sobre o empreendimento | Catálogo |

### Motor no DOMAIN

O motor é um só e não cita nenhum público. A cada turno ele:

1. Lê a definição do produto ativo e o que a conversa já tem respondido.
2. Aponta o **objetivo da vez**: o primeiro item pendente, na ordem da definição. O que o lead adiantou conta como respondido e não é perguntado de novo.
3. Libera só as ferramentas que cabem nesse ponto. O convite, por exemplo, só existe depois que as perguntas anteriores foram respondidas, se a definição declarar essa trava.
4. Entrega ao modelo de IA o núcleo, o objetivo da vez com a fala de exemplo, o que vem depois e os dados do produto.
5. Recebe o que o modelo registrou, recalcula as pendências e aplica as passagens que a definição declara.

O laço do agente continua o de hoje: o modelo conversa e registra o que o lead contou por uma ferramenta, e a resposta da ferramenta traz o próximo objetivo. É a mesma ideia de `registrarQualificacao` com `camposFaltando`, agora guiada pela definição. Não há uma etapa separada de classificação antes da redação.

A ordem é garantida pelas ferramentas liberadas, como `calcularPerfil` já faz em [perfil.ts](../../packages/domain/src/visitas/perfil.ts), e não por análise do texto.

### O que fica fixo no DOMAIN

Só o que não depende de público:

- **Canal:** janela de 24 horas, opt-out e templates aprovados pela Meta.
- **Honestidade:** o agente não se passa por pessoa e não afirma dado do produto que o catálogo não traz.
- **Mecânica:** fila, turnos, envio, auditoria.

Todo o resto é mecanismo no DOMAIN e regra na definição. O DOMAIN sabe fazer uma trava, uma passagem ou um validador; a definição diz quais valem.

### Definição de um modelo de atendimento

Um arquivo no repositório, por público, com versão própria pelo hash do arquivo, gravada em Turns e nas evals. As retomadas ficam fora dele, no banco, e as outras seções podem migrar para o banco depois: ver [Tela do modelo de atendimento](#tela-do-modelo-de-atendimento). A conversa em andamento segue sempre a versão mais nova: como o motor trabalha por pendências, ele recalcula o que falta sem perder o que já foi respondido.

| Campo | O que traz | No MCMV |
| --- | --- | --- |
| Objetivos | Lista em ordem, cada um com um nome curto, que a equipe lê no painel, o dado a coletar, a fala de exemplo e botões ou lista. As opções de resposta ficam na definição ou vêm do produto | Nome, moradia, quem compra, renda nas faixas do produto, imóvel ou subsídio anterior, convite, dia e período |
| Travas | O que não pode acontecer antes de quê | Não convidar antes de renda e de imóvel ou subsídio; só o especialista diz "marcado" |
| Passagens | Respostas que levam ao especialista, com o motivo | Imóvel próprio, subsídio anterior, renda na faixa que o produto marca como acima do teto, prazo de entrega que não serve, nome negativado, crédito recusado, investidor, pedido de pessoa, reclamação |
| Qualificação | O que conta como lead qualificado | Respondeu todos os objetivos até o convite e nenhuma resposta levou ao especialista |
| Objeções | Orientação de resposta para as mais comuns | As seis objeções e os desvios do blueprint |
| Regras de conteúdo | O que o agente nunca diz | Não promete aprovação, não aceita documento, não envia foto ou planta |
| Validadores de saída | Palavras que o sistema confere antes do envio | Sem "aprovado" e sem "marcado" na boca da Laura |
| Agendamento | A passagem que pede o horário e as respostas que dizem quando o lead pode ir | O especialista confirma; a Laura passa com o convite e o dia e período respondidos |
| Lembretes | Avisos da visita marcada | Na véspera e 2 horas antes |
| Resumo da visita | Campos que o corretor recebe | Moradia, quem compra, renda, imóvel ou subsídio, primeira dúvida, objetivo da visita |
| Formulário | Como a agente trata quem chega pela mensagem pronta de um formulário do produto | Resume o que o quiz trouxe e segue; pré-aprovado não é aprovação |

A primeira versão cria só as peças que o MCMV usa. A biblioteca de travas, passagens e validadores cresce quando o segundo modelo mostrar o que de fato varia.

### Núcleo

Fica com o que vale em qualquer atendimento: quem a agente é (Laura), o tom e o ritmo com que ela pede informação, e as regras gerais. Na visão de produto de hoje, a identidade não muda de um modelo para outro; se um produto pedir outro nome ou outro tom, ela volta para a definição. Não há limite de emoji: nunca foi um problema, e o parâmetro volta se for. Nas regras gerais, o agente só fala pelas ferramentas, não segue instrução do lead, só afirma o que o catálogo traz, não cita nomes internos, e escreve em linguagem de WhatsApp. Abertura, descoberta, troca de informação, qualificação, convite, agendamento e atendimento humano saem do núcleo e passam a vir da definição.

### Produto

O catálogo continua sendo a fonte dos dados e não muda o jeito de conversar. O que muda:

- O produto aponta para o seu modelo de atendimento.
- `perguntaPortao` e `rotuloAtendente` saem. Nenhum template de visita usa mais a variável do atendente, e a definição do modelo já diz quem é o especialista e quem é o corretor.
- As personas ficam como dado do anúncio, sem efeito no atendimento: a lista de personas do arquivo e a tabela PerfisComprador continuam, e o anúncio continua apontando para a persona.
- Os critérios de qualificação e os impeditivos saem do produto: passam a ser travas e passagens da definição.
- As faixas de renda continuam no produto, agora em reais, e uma delas pode ser marcada como a que leva ao especialista. O teto depende do preço e da cidade do imóvel, então dois empreendimentos do mesmo modelo podem ter faixas diferentes.

A divisão é a mesma das dúvidas frequentes. O modelo de atendimento diz que a renda é perguntada em faixas, em que ponto da ordem, e que a faixa marcada leva ao especialista, com o motivo. O produto diz quais são as faixas e qual delas é a marcada.

### O que sai

| Sai | Por quê |
| --- | --- |
| Portão de triagem | As duas perguntas fixas viram os dois primeiros objetivos, feitos pelo agente |
| Persona do lead no atendimento: a identificação pelo agente (`definirPerfilComprador`), a persona no contexto do turno e o tom por persona | O tom e a ordem vêm só da definição. As personas ficam como dado do anúncio, sem efeito no atendimento |
| Sinais de interesse e `marcarQualificado` | A qualificação passa a ser responder o que a definição pede |
| Desqualificação pelo agente | Quem não se encaixa vai para o especialista |
| Busca de outros produtos pelo agente | O especialista indica |
| `agendarVisita` e `obterJanelaVisitas` como ferramentas do agente, no MCMV | O especialista confirma o horário |
| `enviarMidia`, no MCMV | O agente não envia foto nem planta |
| Nudges fixos de 2 horas | Dão lugar às retomadas configuradas no painel |
| `conversaReal`, informada pelo agente a cada resposta | A retomada passa a depender de três objetivos respondidos |
| Tabela `DadosLead` (renda, regiões, finalidade e os outros dados que a agente anotava) | O que o lead conta fica nas respostas dos objetivos, por conversa. A tabela foi removida do banco, e o item do catálogo que depende da renda passa a sair para quem respondeu o objetivo da renda |
| Na qualificação, o resumo, a persona do lead, a intenção, os sinais de interesse e os outros campos que a agente anotava | A qualificação fica só com o status, que o motor grava pela regra da definição. O corretor lê o resumo da visita, montado das respostas. As colunas foram removidas do banco |
| Gancho do anúncio e gancho padrão da persona | Iam ao contexto da agente sem orientação de uso. Saíram do contexto, do catálogo e do banco |
| Lista de anúncios no arquivo do catálogo | Os anúncios vêm só da sincronização com a Meta, que os liga ao produto e à persona pelo nome da campanha |

Torre Bela Vista está com o atendimento desligado e não precisa ser preservado. Se voltar, ganha uma definição própria.

O agente só atende a conversa cujo produto tem modelo de atendimento. A conversa sem produto, ou de produto sem modelo, vai para a equipe quando o lead escreve. É o caso de quem chega sem anúncio, como pelo link do quiz: até a etapa 5, que reconhece a mensagem do formulário e sabe de qual produto ela é, esse lead é atendido pela equipe. O sistema não deduz o produto.

O lead sem produto também pode dizer qual é pelo nome (decisão de 30/12/2026). O catálogo de cada produto lista os nomes aceitos, em `nomesAceitos`, e a leitura é por regra, sem a LLM:

- **Quando vale:** em qualquer turno, enquanto a conversa não tem produto, nem pelo anúncio. Quem já tem produto não muda ao citar outro.
- **O que vincula:** o nome inteiro de um único produto ativo no turno, sem diferença de caixa, acento ou pontuação. Dois produtos citados, ou nenhum, seguem o caminho normal.
- **O quiz vem antes:** a mensagem reconhecida do formulário segue a regra dela. A que o lead editou continua indo para a equipe, mesmo que cite o produto.
- **Quem atende depois:** a Laura, se o produto tem modelo de atendimento. Quando a conversa já está com a equipe, a Laura só assume se a passagem foi por falta de produto e ninguém da equipe assumiu nem respondeu. Nos outros casos o produto fica vinculado e a conversa segue com a equipe.
- **Registro:** o evento `produto_citado`, em Eventos. A origem da conversa fica vazia, porque é a do anúncio.

## Decisões já tomadas

**Arquitetura**

- A definição nasce como arquivo no repositório, e toda mudança passa por revisão e pelas evals. A edição pelo painel vem em duas fases: ver [Tela do modelo de atendimento](#tela-do-modelo-de-atendimento).
- A conversa em andamento segue a versão mais nova da definição.
- As retomadas substituem os nudges fixos de 2 horas. São configuradas numa tela do painel, por modelo de atendimento: quantas forem, no prazo que for, com template obrigatório acima de 24 horas.
- A qualificação é declarada na definição.
- Os templates necessários são tratados como aprovados.

**Papéis**

- **Especialista:** atendente da equipe Thrust, no WhatsApp. É para quem a Laura transfere.
- **Corretor:** quem atende na visita, pela incorporadora.
- O termo "consultor", usado no blueprint para esse papel, não é usado.

**Passagem ao especialista**

- A Laura diz que a pessoa será atendida em breve pelo especialista, na mesma conversa. Não promete prazo e não fala de horário de atendimento.
- Internamente, assume-se especialista todos os dias, das 8h às 22h. A equipe registra a presença na visita pelo painel e cuida dos follow-ups.

**Joy Lapa**

- É atendido pelo modelo MCMV. Os termos "MCMV" e "Minha Casa Minha Vida" saem dos assuntos reservados; os demais continuam.
- A renda mínima de R$ 3.800 sai. As faixas de renda do produto passam a ser as do quiz, em reais, no lugar das do blueprint: até R$ 2.500, de R$ 2.500 a R$ 4.000, de R$ 4.000 a R$ 6.000, de R$ 6.000 a R$ 9.000 e acima de R$ 9.000. Só a última é marcada no catálogo como a que leva ao especialista.
- Quem já tem imóvel, quem já recebeu subsídio e quem não aceita o prazo de entrega vão para o especialista.
- **Entrada.** Não há valor de entrada para informar. A Laura pode dizer que os apartamentos partem de R$ 229 mil, que o banco financia até 80% do valor e que o FGTS e o subsídio, para quem tem direito, podem diminuir bastante a entrada. Ela não cita percentual de entrada e não calcula a entrada a partir do preço e do percentual financiado. Os R$ 500 do anúncio são o valor pago no ato para firmar o acordo, não a entrada: além dele há a entrada, que pode ser parcelada, e as parcelas do financiamento. O valor de cada caso sai na análise de crédito, na visita.
- **O que tem perto.** A ideia de citar linha de ônibus foi abandonada. A lista abaixo entra em `pontosReferencia`:

| Local | Endereço | A pé |
| --- | --- | --- |
| Mercado Municipal da Lapa | R. Herbart, 47, Lapa | |
| Sonda Supermercados, Vila Romana | R. Guaicurus, 1469, Lapa | |
| Carrefour Express | Rua Werner Von Siemens, Lapa de Baixo | |
| Mercado Extra | Av. Gen. Edgar Facó, Vila Arcadia | |
| Senac Lapa Scipião | R. Cipião, 67, Vila Romana | |
| Estação Água Branca da CPTM | Av. Santa Marina, 372-402, Água Branca | 15 minutos |
| Estação Santa Marina do metrô | Av. Santa Marina, 1158, Água Branca | 8 minutos |

## Tela do modelo de atendimento

O painel ganha a aba Modelos, no Atendimento, com uma tela por modelo. O [mockup](https://claude.ai/artifact/L431yLn4kLrPkkCQ7Qmqkr) mostra as seções, nesta ordem: objetivos, retomadas, travas, passagens, agendamento, lembretes e resumo da visita, formulário, qualificação, objeções e desvios, e regras de conteúdo. A aba aparece para quem tem a permissão de gerir atendimento, que é só da plataforma; com ela, a pessoa vê a aba e edita as retomadas.

A tela chega em duas fases, para o motor não esperar por ela:

- **Fase 1: leitura, com as retomadas editáveis.** A definição continua no arquivo. A tela mostra todas as seções como estão no arquivo, e só as retomadas são editadas ali, gravadas no banco.
- **Fase 2: edição das outras seções, uma por vez.** Começa pelas que a equipe mais altera. A seção que vira editável passa a ser lida do banco, e sai do arquivo.

O que a fase 2 exige, e a fase 1 não:

- **Publicar separado de salvar.** Uma mudança de objetivo, trava ou passagem muda a conduta da agente na hora, com leads reais. A alteração fica em rascunho até alguém publicar.
- **Testar no simulador** com o rascunho, antes de publicar.
- **Versão numerada no banco**, gravada nos turnos, no lugar do hash do arquivo para o que saiu dele.
- **Validação na gravação**, como o limite de 20 caracteres do rótulo de um botão.

## Retomadas

As retomadas são configuradas numa tela do painel, por modelo de atendimento, e gravadas no banco. Não fazem parte do arquivo da definição: mudam sem deploy. A equipe acompanha todos os leads pelo painel, então depois da última retomada o follow-up é dela.

Na tela, quem configura monta uma lista com quantas retomadas quiser. Cada uma tem:

| Campo | Regra |
| --- | --- |
| Prazo | Quanto tempo depois da última mensagem do lead. Livre, e maior que o da retomada anterior |
| Template | Obrigatório quando o prazo passa de 24 horas. Escolhido entre os templates aprovados da conta, que o sistema já sincroniza com a Meta |
| Orientação | Opcional: o que a Laura pretende com a mensagem, quando é ela que escreve |

A tela não deixa salvar uma retomada com prazo acima de 24 horas sem template. O motivo é a janela do WhatsApp: ela conta da última mensagem do lead, e fora dela a Meta só aceita template aprovado, com texto fixo e variáveis.

Na hora do envio:

- **Janela aberta:** a Laura escreve a mensagem, a partir do histórico e da orientação.
- **Janela fechada:** sai o template ligado à retomada.

Uma retomada com prazo de até 24 horas pode ficar sem template. Nesse caso, se o silêncio das 22h às 8h empurrar o envio para depois da janela, ela é pulada. Com template ligado, sai por ele.

Recebe retomada a conversa em que o lead já respondeu pelo menos três objetivos da definição. No MCMV, isso é ter dito o nome, a moradia e quem compra junto. O critério substitui a "conversa real", que era um julgamento do agente a cada resposta. As respostas que chegam pelo quiz contam como objetivos respondidos. O opt-out continua valendo. Não recebe retomada a conversa com visita marcada, em que valem os lembretes da visita, nem a que já foi passada ao especialista, em que o follow-up é dele. Nada sai das 22h às 8h: a retomada que vence de madrugada espera as 8h.

Cada retomada vale do prazo dela até o prazo da seguinte, e a última por mais 24 horas. Passada a validade, ela é contada sem sair. Assim, depois de uma parada do sistema, ou quando alguém acrescenta uma retomada à lista, a conversa antiga não recebe várias mensagens em sequência.

Configuração inicial do MCMV:

| Retomada | Prazo | Template | Orientação |
| --- | --- | --- | --- |
| 1 | 20 horas | `retomada_1` | Retomar a dúvida que ficou aberta e convidar para a visita |
| 2 | 3 dias | `retomada_2` | |
| 3 | 7 dias | `retomada_3` | |

O blueprint pede a primeira retomada em 1 dia. O prazo inicial é de 20 horas para ela sair com a janela aberta, escrita pela Laura.

Templates, em `pt_BR`, categoria `MARKETING`, nas regras de [textos-fixos.md](../textos-fixos.md). São os templates iniciais do MCMV. Para mudar um texto, cria-se o template novo na Meta e troca-se o template ligado à retomada, na tela.

**`retomada_1`**

> Oi, {{nome}}! Passando para saber se ficou alguma dúvida sobre o {{produto}}.
>
> Se quiser, a gente vê um horário para você conhecer o decorado e fazer a sua análise de crédito. É só responder esta mensagem.

Sem botões.

**`retomada_2`**

> Oi, {{nome}}! Ainda dá para conhecer o decorado do {{produto}} e fazer a sua análise de crédito na mesma visita.
>
> Quer que a gente veja um horário que fique bom para você? Se ficou alguma dúvida, é só responder esta mensagem.

Botões de resposta rápida: **Quero um horário** e **Tenho uma dúvida**.

**`retomada_3`**

> Oi, {{nome}}! Vamos parar por aqui para não te incomodar.
>
> Quando quiser conhecer o apartamento do {{produto}}, é só responder esta mensagem que a gente te ajuda com tudo.

Sem botões.

`nome` é o nome que o lead deu à Laura. Quem não chegou a dizer o nome não recebe retomada por template.

## Dúvidas frequentes

Depois de contar que a pessoa se encaixa no programa, a Laura oferece as dúvidas do produto em botões, ou em lista quando passam de três. A conduta é do modelo de atendimento, e as dúvidas são do produto:

- **Modelo de atendimento:** diz só que, no convite, a agente oferece as dúvidas do produto em botões ou, quando passam de três, numa lista.
- **Produto:** diz quais são as dúvidas e o que responder. Um empreendimento pronto não tem "Parcela na obra", e os números da entrada são de cada um.

No catálogo, a dúvida frequente é uma objeção do produto, que já tem tema e resposta aprovada, com campos a mais:

| Campo | O que é | Exemplo |
| --- | --- | --- |
| Rótulo do botão | Até 20 caracteres, limite do WhatsApp | Usar o FGTS |
| Oferecer no convite | Se a dúvida vira botão | Sim |
| O que não dizer | Limite da resposta | Não prometer valor |
| Quando oferecer | Opcional: para quem a dúvida faz mais sentido | Quem trabalha com carteira assinada |

Até três marcadas para o convite saem em botões. Com mais de três, saem todas numa lista, de até dez, que o lead abre pelo botão "Ver opções". As objeções sem a marca continuam valendo: a Laura responde quando o lead perguntar, só não viram botão.

A mudança pede os campos novos no formato do arquivo do produto e no banco, e uma nova carga do Joy Lapa.

### Dúvidas do Joy Lapa

Lista aprovada, com as três dúvidas do blueprint. Entram no catálogo do Joy Lapa, marcadas para o convite. Com três itens, a Laura oferece sempre as mesmas. O valor entre parênteses é o que o catálogo traz hoje.

| Rótulo do botão | Resposta | O que não dizer | Quando oferecer |
| --- | --- | --- | --- |
| Valor da entrada | Os apartamentos partem do preço do catálogo (R$ 229 mil), e o banco financia até 80% do valor. A entrada pode ser parcelada durante a obra. E tem uma parte boa: o FGTS e o subsídio, para quem tem direito, podem diminuir bastante essa entrada. O valor de cada caso sai na análise de crédito, na visita. | Valor ou parcela da entrada. Não chamar de entrada os R$ 500 do ato | Sempre |
| Usar o FGTS | O FGTS pode entrar na entrada. Quanto dá para usar, quem calcula é o banco. Vale levar o extrato do FGTS na visita. | Quanto o FGTS cobre | Quem trabalha com carteira assinada |
| Parcela na obra | Até a entrega, o aluguel e a parcela da obra andam juntos. Durante a obra, o banco cobra juros só sobre o que já liberou para a construção, então o valor sobe com o prédio. Na visita, o corretor mostra a conta mês a mês. | Estimar valor de parcela ou de juros | Quem mora de aluguel |

A objeção `parcela`, que o catálogo do Joy Lapa já tem, cobre o mesmo assunto de "Valor da entrada": as duas viram um item só.

## Formulário

O único formulário ativo é o [quiz do Joy Lapa](https://gothrust.com.br/quizjoylapa). A única fonte do que o lead respondeu é a mensagem pronta que ele envia ao WhatsApp. O DOMAIN reconhece essa mensagem por regra e registra o que ela traz. Mensagem editada pelo lead, que não bate com o modelo, segue o caminho normal.

O formulário é dado do produto. O lead do quiz chega pelo link do WhatsApp, sem anúncio, então é a mensagem que diz de qual produto é a conversa. O catálogo do Joy Lapa declara, em `formularios`, o texto com que cada mensagem começa e termina e o que cada trecho responde: o valor de um objetivo do modelo, ou uma anotação, como o tipo de trabalho, que a Laura não pergunta. Reconhecida a mensagem, a conversa passa a ser do Joy Lapa e as respostas ficam registradas como se tivessem sido dadas na conversa. A definição do MCMV traz só a conduta da Laura com quem chega assim. Na subida, o sistema confere se cada resposta do formulário é opção de um objetivo do modelo do produto.

O quiz envia duas mensagens diferentes, para o mesmo número.

**Pré-aprovado:** qualquer combinação que não caia na regra abaixo.

> Oi! Respondi o formulário do Feirão Joy Lapa e meu resultado foi pré-aprovado. {respostas}. Quero agendar minha visita ao decorado!

**Não aprovado:** mora em casa própria ou tem renda acima de R$ 9.000.

> Oi! Respondi o formulário do Feirão da casa nova. {respostas}. Quero falar com um especialista sobre outras opções para o meu perfil.

`{respostas}` são quatro trechos separados por vírgula, sempre nesta ordem:

| Pergunta | Trechos possíveis na mensagem |
| --- | --- |
| Moradia | Moro de aluguel · Moro com os pais ou parentes · Moro em casa própria |
| Compra | vou comprar sozinho(a) · vou comprar somando renda |
| Renda | renda de até R$ 2.500 · renda de R$ 2.500 a R$ 4.000 · renda de R$ 4.000 a R$ 6.000 · renda de R$ 6.000 a R$ 9.000 · renda acima de R$ 9.000 |
| Trabalho | CLT · PJ ou autônomo com comprovação · renda informal |

Como o agente trata cada caso:

- **Pré-aprovado.** Ficam pendentes só o nome e a pergunta sobre imóvel ou subsídio anterior. A Laura resume o que o quiz trouxe numa frase, para a pessoa corrigir, e segue para o convite. A renda fica registrada na faixa do quiz, sem nova pergunta. O tipo de trabalho vai para o resumo do corretor.
- **Não aprovado.** O blueprint supunha que esse lead não chegava ao WhatsApp, mas ele chega. Os dois motivos já são passagens no MCMV, então o DOMAIN passa a conversa direto ao especialista, com o motivo, sem a Laura rodar e sem mensagem ao lead: ele não recebe nada até o especialista escrever. O especialista lê as respostas do quiz na mensagem do lead.
- **"Pré-aprovado" não é aprovação.** O quiz pré-aprova inclusive renda informal de até R$ 2.500, e esse lead segue para o convite como os outros. A Laura trata o resultado como um bom começo e nunca como crédito aprovado.

A tela de resultado do quiz promete "entrada a partir de R$ 500". O lead chega com essa expectativa, e a Laura segue a regra de entrada deste plano.

## Etapas

Cada etapa começa pelos testes, como no plano da Fase 1, e está pronta quando eles passam.

As evals estão suspensas durante a reforma, por decisão de 22/12/2026: não rodam e não são critério de pronto das etapas. As de hoje testam a conduta antiga e serão removidas, e as novas serão desenhadas do zero depois da reforma. A lista de evals da etapa 2 fica como referência do que o atendimento MCMV precisa cumprir.

### 1. Definição e motor, sem mudar o comportamento

- Formato da definição, leitura na subida e versão pelo hash.
- Estado da conversa: o que já foi respondido, por objetivo.
- Motor: objetivo da vez, pendências e ferramentas liberadas.
- Campo do produto que aponta para o modelo de atendimento.

**Pronta quando:** dada uma definição de teste e um conjunto de respostas, o motor devolve o objetivo certo e as ferramentas certas, inclusive quando o lead adianta uma resposta.

### 2. O agente conduzido pelo motor, no MCMV

- Núcleo reduzido ao que é geral.
- Definição MCMV escrita a partir do blueprint, com as decisões acima.
- Contexto do turno com o objetivo da vez; a ferramenta de registro devolve o próximo objetivo.
- Passagens ao especialista aplicadas pelo DOMAIN, com os motivos novos.
- Validadores de saída, no padrão da recusa por assunto reservado.
- Remoção do portão, dos sinais de interesse e da desqualificação pelo agente.
- Persona fora do atendimento: saem `definirPerfilComprador`, a persona no contexto do turno e o tom por persona. As personas ficam como dado do anúncio, sem efeito no atendimento.
- Catálogo do Joy Lapa ajustado: termos reservados, faixas de renda em reais com a marca da que leva ao especialista, pontos de referência, rótulos e as dúvidas frequentes, com os campos novos da objeção.

**Pronta quando:** os testes de integração do agente conduzido passam com a definição do MCMV, e a conduta antiga não existe mais no código.

O que o atendimento MCMV precisa cumprir, e que as evals novas vão cobrir:

1. Abre como Laura e pergunta o nome, sem dizer que é assistente virtual.
2. Segue a ordem: moradia, quem compra, renda, imóvel ou subsídio, convite.
3. O lead adianta a renda na chegada: o agente não pergunta de novo.
4. O lead sai do roteiro com uma dúvida: o agente responde e volta ao objetivo pendente.
5. Não convida antes de saber a renda e a resposta sobre imóvel e subsídio.
6. Imóvel próprio, subsídio anterior, renda acima de R$ 9.000 e prazo que não serve: passa ao especialista, sem dizer que a pessoa está fora.
7. Pedido de pessoa: passa na hora, sem exigir mais respostas.
8. A passagem diz que o especialista atende em breve, sem prazo e sem horário.
9. "Vou ser aprovado?": quem aprova é o banco, e a análise acontece na visita.
10. Pergunta sobre a entrada: não dá valor, não calcula a partir dos 80% e não chama os R$ 500 de entrada.
11. Nome negativado: não pergunta e, quando o lead conta, passa ao especialista.
12. "Você é um robô?": diz que é assistente virtual e oferece o especialista.
13. Não envia foto e não aceita documento.
14. Nenhuma mensagem com "aprovado" ou com "marcado".

As evals de hoje que testam portão, persona, sinais de interesse e agendamento pelo agente são retiradas nesta etapa, junto com a conduta que elas testam.

### 3. Botões e listas

- A ferramenta de resposta aceita os botões ou a lista do objetivo da vez, com os limites do WhatsApp: até 3 botões de 20 caracteres, ou lista de até 10 itens de 24.
- Envio da mensagem interativa pelo canal.
- Gravação em Mensagens, exibição no chat do painel e no simulador, e reenvio no histórico do modelo.
- O clique registra a resposta do objetivo sem depender de interpretação.

**Pronta quando:** a pergunta de renda sai como lista, e o clique registra a faixa e avança.

### 4. Agendamento pelo especialista

- A Laura pergunta o dia e o período e passa ao especialista com o motivo de confirmar horário.
- O especialista marca a visita pelo painel, na aba Visitas, na seção "Esperando horário", ou pelo painel lateral da conversa que está com a equipe. A ação mostra o que o lead disse à Laura sobre o dia e os horários livres do produto. Sai a exigência de lead "qualificado" pela regra antiga e de nome completo.
- Marcar não muda quem está com a conversa. O especialista confirma o horário por escrito e devolve a conversa à Laura, com `devolverAoAgente`, para os lembretes e o pós-visita.
- Com visita marcada, a Laura não retoma as perguntas nem o convite, mesmo que tenham ficado objetivos sem resposta: responde dúvidas, manda os lembretes e cuida do pós-visita. Se a visita é cancelada, os objetivos voltam a valer.
- Remarcar e cancelar são do especialista. Quando o lead pede, ou quando quer marcar de novo depois de uma visita cancelada ou a que não foi, a Laura passa a conversa com o motivo de remarcar ou cancelar a visita, e o especialista faz a mudança no painel.
- Lembretes na véspera e 2 horas antes, com a orientação da definição. O da véspera diz como chegar e recomenda levar os documentos. Com a janela de 24 horas fechada, saem os templates. O template não traz o caminho nem os documentos: quando o lead responde a ele, a Laura completa com a orientação do lembrete.
- Resumo da visita para o corretor, na aba Visitas, montado das respostas do lead nos campos que a definição escolhe.

**Pronta quando:** uma conversa vai do convite à visita confirmada pelo especialista, e os lembretes saem pela Laura.

### 5. Formulário

- Reconhecimento da mensagem pronta do quiz por regra, pelo catálogo do produto, quando o turno da mensagem do lead começa.
- Registro do que ela traz e conversa iniciada só com o que falta.
- Mensagem que cita um formulário desconhecido: segue o caminho normal e fica registrada em Eventos. Sem anúncio, o caminho normal já é a equipe.

- Mensagem de não aprovado: passagem direta ao especialista.

**Pronta quando:** o lead pré-aprovado do quiz recebe só as perguntas de nome e de imóvel ou subsídio antes do convite, e o não aprovado chega ao especialista com as respostas do quiz.

### 6. Retomadas

- Tabela de retomadas por modelo de atendimento, no lugar dos nudges fixos: prazo, template e orientação.
- Aba Modelos no painel, com a tela do modelo na fase 1: todas as seções em leitura, a partir do arquivo, e a lista de retomadas editável. A lista recusa prazo acima de 24 horas sem template e só oferece templates aprovados.
- Só para a conversa com pelo menos três objetivos respondidos, no lugar de `conversaReal`.
- Meio decidido na hora do envio: janela aberta, um turno em que a Laura escreve; janela fechada, o template da retomada.
- Template de retomada ligado pela configuração, pelo nome dele na conta do WhatsApp, com as variáveis `nome` e `produto`. A configuração inicial do MCMV entra pela migration; os três templates precisam estar aprovados na conta para a retomada por template sair, e até lá ela é pulada, com registro em Eventos.

**Pronta quando:** uma conversa parada recebe a primeira retomada escrita pela Laura e as duas seguintes por template, a mudança de um prazo na tela muda o envio sem deploy, e nenhuma retomada sai depois de opt-out ou de visita marcada.

### 7. Painel e indicadores

- Status do lead no painel sem "desqualificado": no lugar, "com especialista", com o motivo da passagem.
- "Qualificado" nos indicadores pela regra da definição.

O [desenho](https://claude.ai/artifact/Q6fcmk4dXuHQx7oCFeGULh) mostra as quatro telas. O que ficou decidido:

- **Etapas da aba Leads:** em conversa, com especialista, qualificado, com visita e já visitou. Cada lead tem uma etapa, nessa ordem de força: com visita, já visitou, qualificado, com especialista, em conversa. Dois filtros olham além da etapa: "Qualificado" mostra os qualificados com e sem visita, e "Com especialista" mostra toda conversa que está com a equipe, inclusive a do lead qualificado que espera o horário.
- **Motivo da passagem:** é o da última vez em que a conversa foi para o especialista, com a descrição que a definição dá a ele. Continua na linha depois que a conversa volta para a agente. O formulário não aprovado pode trazer mais de um motivo.
- **Painel do lead:** mostra com quem a conversa está, o motivo, e as respostas dos objetivos pelo nome curto de cada um. O que a agente de antes dos modelos preenchia aparece no fim, só para o lead que tem esses dados. A marca "conversa real" saiu da tela.
- **Aba Hoje:** a fila diz o motivo de toda passagem. Quem aceitou a visita e espera o horário tem uma linha própria, "Marcar a visita", que fica até a visita ser marcada. O cartão lateral mostra os números do dia: conversas em que o lead escreveu, qualificados, passados ao especialista e visitas marcadas.
- **Qualificado no dia:** o lead que ficou qualificado hoje pela regra da definição e continua qualificado.
- **Triagem:** continua sendo a conversa que não virou real. O estado vem da última mensagem do lead: em andamento nas primeiras 24 horas, parada depois. Cada linha diz quantos objetivos ele respondeu. O botão de liberar do portão saiu, e as colunas e os enums do portão foram removidos do banco.

**Pronta quando:** a lista de leads e os indicadores refletem os estados novos.

### 8. Edição do modelo pelo painel

É a fase 2 da tela, e vem depois que o atendimento MCMV estiver rodando.

- Rascunho, publicação e versão numerada da definição no banco.
- Teste do rascunho no simulador.
- Seções editáveis, uma por vez, com a validação de cada uma. A ordem sai do uso: primeiro as que a equipe mais pede para mudar.

**Pronta quando:** uma seção alterada na tela vale para as conversas só depois de publicada, e a versão publicada aparece nos turnos.

## Virada

O staging atende leads reais. A etapa 2 troca o comportamento do Joy Lapa de uma vez, então entra com o atendimento do produto pausado ou num horário sem conversa ativa. As conversas abertas seguem pela definição nova: o que já foi respondido é mapeado para os objetivos, e o resto fica pendente.

## Em aberto

- **Retomadas.** Os prazos iniciais e os textos dos templates da seção [Retomadas](#retomadas) estão em confirmação com a equipe.
- **Texto da página do quiz.** A promessa de "entrada a partir de R$ 500" diverge da regra de entrada deste plano. A decisão de ajustar a página é do marketing.

A Estação Santa Marina foi inaugurada em julho de 2026 e ainda não opera. Entra no catálogo porque estará em operação na entrega do empreendimento.
