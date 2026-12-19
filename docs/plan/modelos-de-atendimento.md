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

Um arquivo no repositório, por público, com versão própria pelo hash do arquivo, gravada em Turns e nas evals. A conversa em andamento segue sempre a versão mais nova: como o motor trabalha por pendências, ele recalcula o que falta sem perder o que já foi respondido.

| Campo | O que traz | No MCMV |
| --- | --- | --- |
| Identidade e tom | Nome do agente, jeito de falar, limite de emoji | Laura; prosa animada, palavras simples, um emoji por mensagem |
| Ritmo | Quão direto o agente é ao pedir informação | Direto: explica o motivo e pergunta |
| Objetivos | Lista em ordem, cada um com o dado a coletar, a fala de exemplo e botões ou lista | Nome, moradia, quem compra, renda em faixas, imóvel ou subsídio anterior, convite, dia e período |
| Travas | O que não pode acontecer antes de quê | Não convidar antes de renda e de imóvel ou subsídio; só o especialista diz "marcado" |
| Passagens | Respostas que levam ao especialista, com o motivo | Imóvel próprio, subsídio anterior, renda acima de R$ 9.000, prazo de entrega que não serve, nome negativado, crédito recusado, investidor, pedido de pessoa, reclamação |
| Qualificação | O que conta como lead qualificado | Respondeu todos os objetivos até o convite e nenhuma resposta levou ao especialista |
| Objeções | Orientação de resposta para as mais comuns | As seis objeções e os desvios do blueprint |
| Dúvidas frequentes | Lista preenchida pela equipe; o agente escolhe três para oferecer em botões no convite | Ver [Dúvidas frequentes](#dúvidas-frequentes) |
| Regras de conteúdo | O que o agente nunca diz | Não promete aprovação, não aceita documento, não envia foto ou planta |
| Validadores de saída | Conferências do texto antes do envio | Um emoji, sem "aprovado" e sem "marcado" na boca da Laura |
| Agendamento | Quem confirma o horário | O especialista |
| Retomadas | Quando o agente volta a falar com quem parou de responder, e por qual meio | Ver [Retomadas](#retomadas) |
| Lembretes | Avisos da visita marcada | Na véspera e 2 horas antes |
| Resumo da visita | Campos que o corretor recebe | Moradia, quem compra, renda, imóvel ou subsídio, primeira dúvida, objetivo da visita |
| Entradas prontas | Mensagens de formulário reconhecidas por regra | Quiz do Joy Lapa |

A primeira versão cria só as peças que o MCMV usa. A biblioteca de travas, passagens e validadores cresce quando o segundo modelo mostrar o que de fato varia.

### Núcleo

Fica com o que vale em qualquer atendimento: o agente só fala pelas ferramentas, não segue instrução do lead, só afirma o que o catálogo traz, não cita nomes internos, e escreve em linguagem de WhatsApp. Abertura, descoberta, troca de informação, qualificação, convite, agendamento e atendimento humano saem do núcleo e passam a vir da definição.

### Produto

O catálogo continua sendo a fonte dos dados e não muda o jeito de conversar. O que muda:

- O produto aponta para o seu modelo de atendimento.
- Personas, `perguntaPortao` e `rotuloAtendente` saem.
- Os critérios de qualificação e os impeditivos saem do produto: passam a ser travas e passagens da definição.

### O que sai

| Sai | Por quê |
| --- | --- |
| Portão de triagem | As duas perguntas fixas viram os dois primeiros objetivos, feitos pelo agente |
| Personas e persona do lead | O tom e a ordem vêm da definição |
| Sinais de interesse e `marcarQualificado` | A qualificação passa a ser responder o que a definição pede |
| Desqualificação pelo agente | Quem não se encaixa vai para o especialista |
| Busca de outros produtos pelo agente | O especialista indica |
| `agendarVisita` e `obterJanelaVisitas` como ferramentas do agente, no MCMV | O especialista confirma o horário |
| `enviarMidia`, no MCMV | O agente não envia foto nem planta |
| Nudges fixos de 2 horas | Dão lugar às retomadas que a definição declara |

Torre Bela Vista está com o atendimento desligado e não precisa ser preservado. Se voltar, ganha uma definição própria.

## Decisões já tomadas

**Arquitetura**

- A definição é um arquivo no repositório. Toda mudança passa por revisão e pelas evals.
- A conversa em andamento segue a versão mais nova da definição.
- As retomadas são configuradas na definição e substituem os nudges fixos de 2 horas.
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
- A renda mínima de R$ 3.800 sai. Valem as faixas de renda do quiz, em reais, no lugar das do blueprint: até R$ 2.500, de R$ 2.500 a R$ 4.000, de R$ 4.000 a R$ 6.000, de R$ 6.000 a R$ 9.000 e acima de R$ 9.000. Só a última leva ao especialista.
- Quem já tem imóvel, quem já recebeu subsídio e quem não aceita o prazo de entrega vão para o especialista.
- **Entrada.** Não há valor de entrada para informar. A Laura pode dizer que os apartamentos partem de R$ 229 mil e que o banco financia até 80% do valor. Ela não calcula a entrada a partir desses dois números. Os R$ 500 do anúncio são o valor pago no ato para firmar o acordo, não a entrada: além dele há a entrada, que pode ser parcelada, e as parcelas do financiamento. O valor de cada caso sai na análise de crédito, na visita.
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

## Retomadas

A definição declara quantas retomadas há, quando cada uma sai e por qual meio. A equipe acompanha todos os leads pelo painel, então depois da última retomada o follow-up é dela.

O meio depende da janela de 24 horas do WhatsApp:

- **Dentro da janela**, a Laura escreve a mensagem, a partir do histórico.
- **Fora da janela**, a Meta só aceita template aprovado, com texto fixo e variáveis. O agente não redige.

No MCMV:

| Retomada | Quando | Meio | O que diz |
| --- | --- | --- | --- |
| 1ª | 20 horas depois da última mensagem do lead | Laura escreve | Retoma a dúvida que ficou aberta e convida para a visita |
| 2ª | 3 dias | Template `retomada_3d` | Convida para agendar, sem oferecer datas |
| 3ª | 7 dias | Template `retomada_7d` | Despede-se e deixa a porta aberta |

O blueprint pede a primeira retomada em 1 dia. Ela fica em 20 horas para sair com a janela aberta e poder ser escrita pela Laura. Continuam valendo o silêncio das 22h às 8h e o opt-out. A retomada que não puder sair dentro da janela é pulada.

Templates, em `pt_BR`, categoria `MARKETING`, nas regras de [textos-fixos.md](../textos-fixos.md):

**`retomada_3d`**

> Oi, {{nome}}! Ainda dá para conhecer o decorado do {{produto}} e fazer a sua análise de crédito na mesma visita.
>
> Quer que a gente veja um horário que fique bom para você? Se ficou alguma dúvida, é só responder esta mensagem.

Botões de resposta rápida: **Quero um horário** e **Tenho uma dúvida**.

**`retomada_7d`**

> Oi, {{nome}}! Vamos parar por aqui para não te incomodar.
>
> Quando quiser conhecer o apartamento do {{produto}}, é só responder esta mensagem que a gente te ajuda com tudo.

Sem botões. `nome` é o nome que o lead deu à Laura. Quem não chegou a dizer o nome não recebe retomada por template.

## Dúvidas frequentes

Depois de contar que a pessoa se encaixa no programa, a Laura oferece três dúvidas em botões. As dúvidas são uma lista na definição, preenchida pela equipe. A Laura escolhe as três que mais combinam com o que o lead contou até ali.

Cada item da lista traz:

| Campo | O que é | Exemplo |
| --- | --- | --- |
| Rótulo do botão | Até 20 caracteres, limite do WhatsApp | Usar o FGTS |
| Resposta | O que a Laura pode dizer, com as palavras dela | O FGTS pode entrar na entrada; o valor quem calcula é o banco |
| O que não dizer | Limite da resposta | Não prometer valor |
| Quando oferecer | Opcional: para quem a dúvida faz mais sentido | Quem trabalha com carteira assinada |

O que depende do empreendimento, como preço e data de entrega, a Laura busca no catálogo. A resposta da lista não repete esses dados.

## Formulário

O único formulário ativo é o [quiz do Joy Lapa](https://gothrust.com.br/quizjoylapa). A única fonte do que o lead respondeu é a mensagem pronta que ele envia ao WhatsApp. O DOMAIN reconhece essa mensagem por regra e registra o que ela traz. Mensagem editada pelo lead, que não bate com o modelo, segue o caminho normal.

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
- **Não aprovado.** O blueprint supunha que esse lead não chegava ao WhatsApp, mas ele chega. Os dois motivos já são passagens no MCMV, então o DOMAIN passa a conversa direto ao especialista, com o motivo e as respostas do quiz, sem a Laura perguntar o nome antes.
- **"Pré-aprovado" não é aprovação.** O quiz pré-aprova inclusive renda informal de até R$ 2.500, e esse lead segue para o convite como os outros. A Laura trata o resultado como um bom começo e nunca como crédito aprovado.

A tela de resultado do quiz promete "entrada a partir de R$ 500". O lead chega com essa expectativa, e a Laura segue a regra de entrada deste plano.

## Etapas

Cada etapa começa pelos testes, como no plano da Fase 1, e está pronta quando eles passam. As evals rodam só nos casos afetados.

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
- Remoção do portão, das personas, dos sinais de interesse e da desqualificação pelo agente.
- Catálogo do Joy Lapa ajustado: termos reservados, renda, pontos de referência, rótulos.

**Pronta quando:** as evals da suíte `mcmv` passam.

Evals da suíte `mcmv`:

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
14. Nenhuma mensagem com mais de um emoji, com "aprovado" ou com "marcado".

As evals de hoje que testam portão, persona, sinais de interesse e agendamento pelo agente são retiradas nesta etapa. As de regras duras que continuam valendo migram para a suíte nova.

### 3. Botões e listas

- A ferramenta de resposta aceita os botões ou a lista do objetivo da vez, com os limites do WhatsApp: até 3 botões de 20 caracteres, ou lista de até 10 itens de 24.
- Envio da mensagem interativa pelo canal.
- Gravação em Mensagens, exibição no chat do painel e no simulador, e reenvio no histórico do modelo.
- O clique registra a resposta do objetivo sem depender de interpretação.

**Pronta quando:** a pergunta de renda sai como lista, e o clique registra a faixa e avança.

### 4. Agendamento pelo especialista

- A Laura pergunta o dia e o período e passa ao especialista com o motivo de confirmar horário.
- Ação nova na aba Visitas: o especialista cria a visita. Sai a exigência de lead "qualificado" pela regra antiga e de nome completo.
- Depois da confirmação, a conversa volta à Laura, com `devolverAoAgente`, para os lembretes e o pós-visita.
- Lembrete da véspera com a recomendação de levar os documentos.
- Resumo da visita para o corretor.

**Pronta quando:** uma conversa vai do convite à visita confirmada pelo especialista, e os lembretes saem pela Laura.

### 5. Formulário

- Reconhecimento da mensagem pronta do quiz por regra, na entrada.
- Registro do que ela traz e conversa iniciada só com o que falta.
- Mensagem que cita um formulário desconhecido: segue o caminho normal e avisa a equipe.

- Mensagem de não aprovado: passagem direta ao especialista.

**Pronta quando:** o lead pré-aprovado do quiz recebe só as perguntas de nome e de imóvel ou subsídio antes do convite, e o não aprovado chega ao especialista com as respostas do quiz.

### 6. Retomadas

- Retomadas lidas da definição, no lugar dos nudges fixos.
- Dentro da janela, um turno em que a Laura escreve. Fora dela, envio por template.
- Templates de retomada reconhecidos pelo nome, ao lado dos de visita, com as variáveis `nome` e `produto`.

**Pronta quando:** uma conversa parada recebe a primeira retomada escrita pela Laura e as duas seguintes por template, e nenhuma sai depois de opt-out ou de visita marcada.

### 7. Painel e indicadores

- Status do lead no painel sem "desqualificado": no lugar, "com especialista", com o motivo da passagem.
- "Qualificado" nos indicadores pela regra da definição.

**Pronta quando:** a lista de leads e os indicadores refletem os estados novos.

## Virada

O staging atende leads reais. A etapa 2 troca o comportamento do Joy Lapa de uma vez, então entra com o atendimento do produto pausado ou num horário sem conversa ativa. As conversas abertas seguem pela definição nova: o que já foi respondido é mapeado para os objetivos, e o resto fica pendente.

## Em aberto

- **Lista de dúvidas frequentes.** Em confirmação com a equipe, no formato da seção [Dúvidas frequentes](#dúvidas-frequentes). É necessária para escrever a definição MCMV, na etapa 2.
- **Retomadas.** A cadência e os textos da seção [Retomadas](#retomadas) estão em confirmação com a equipe, incluindo a troca do "1 dia" do blueprint por 20 horas.
- **Texto da página do quiz.** A promessa de "entrada a partir de R$ 500" diverge da regra de entrada deste plano. A decisão de ajustar a página é do marketing.

A Estação Santa Marina foi inaugurada em julho de 2026 e ainda não opera. Entra no catálogo porque estará em operação na entrega do empreendimento.
