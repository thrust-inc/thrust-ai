# Portão de triagem e eventos na conversa real (A46, A47, A48)

Spec de três mudanças que andam juntas:

- **A46.** Um portão antes do agente. Ele faz duas perguntas fixas, que o lead responde digitando, e só depois o agente entra.
- **A47.** O `LeadSubmitted` e o `ViewContent` deixam de sair na primeira mensagem e passam a sair quando a conversa vira real.
- **A48.** A aba Conversas passa a mostrar só as conversas reais. As outras ficam numa aba nova, **Triagem**.

O motivo é o mesmo da A45. Nas campanhas click-to-WhatsApp de teste, a maior parte das conversas é de quem mandou a mensagem pronta do anúncio, um cumprimento ou texto sem sentido e sumiu. Hoje cada uma dessas conversas custa um turno do agente, com o prompt inteiro. Ela também gera um `LeadSubmitted`, então o sinal que vai à Meta é o mesmo de "mandou mensagem", e a otimização por ele não filtra nada.

## Definição de conversa real

Hoje `conversaReal` é a marca que o agente grava no `responder` (A45). Com o portão, o agente só roda depois que o portão abre, então a definição passa a ser:

- **Conversa com portão:** fica real quando o lead responde às duas perguntas e o verificador confirma (`respondeu`), ou quando o verificador classifica a mensagem como pergunta de verdade (decisão 1). Quem grava a marca é o DOMAIN, no mesmo turno em que o portão abre, antes de o agente rodar.
- **Portão aberto por outro caminho** (falha ou timeout do verificador, liberação manual pela equipe): o portão abre **sem** a marca, e o agente julga pela A45. Uma queda do modelo não pode mandar lixo como `LeadSubmitted` para a Meta.
- **Conversa sem portão** (produto com o portão desligado, conversa que já existia no deploy, lead sem anúncio, veja a decisão 3): segue a A45, e o agente marca no `responder`.

Nos três casos, o agente continua informando `conversaReal` em todo `responder`. Quando o portão abre com a marca, o `responder` do mesmo turno não pode apagá-la: o `false` do agente só passa a valer a partir do turno seguinte. O nudge continua lendo a marca como hoje. Os eventos e a aba usam o **primeiro** momento em que a marca fica verdadeira, gravado em `Conversas.dataConversaReal`. Se a marca voltar a falso depois, nada é desfeito: o evento já saiu, a conversa continua na aba Conversas, e o nudge para de sair, como na A45.

## A46. Portão de triagem

### Fluxo

```
mensagem do lead (depois do debounce)
  └─ etapaPortao = aberto? ── sim ──> agente, como hoje
        └─ não: pré-filtro por regra, e o verificador só quando a regra não decide
              ├─ etapa nome
              │    ├─ respondeu ──> grava nomePreferido, envia a pergunta 2, etapa = pergunta
              │    ├─ fez uma pergunta de verdade ──> abre o portão (decisão 1)
              │    └─ não respondeu ──> 1ª vez: reformula. 2ª vez: silêncio, etapa fica
              └─ etapa pergunta
                   ├─ respondeu ──> grava a resposta, abre o portão, conversa real, agente
                   ├─ fez uma pergunta de verdade ──> abre o portão (decisão 1)
                   └─ não respondeu ──> 1ª vez: reformula. 2ª vez: silêncio, etapa fica
```

A primeira mensagem passa por um pré-filtro por regra, sem modelo. Se ela é vazia (o texto pronto do anúncio, igual ou quase igual, uma saudação da lista, risada, emoji, figurinha, texto sem letras), recebe a pergunta 1 direto, com zero token. Só a mensagem que sobra do pré-filtro vai ao verificador, para ver se é pergunta de verdade (decisão 1). Sem a decisão 1, a primeira mensagem não vai ao modelo nunca. O silêncio no fim da segunda tentativa não fecha nada: se o lead voltar a escrever, o portão retoma da etapa onde parou, com a contagem de tentativas zerada.

### Onde roda

No `rodarTurno`, antes de montar o contexto e de chamar o agente. A etapa é decidida no primeiro `rodarTurno` da conversa, e não quando ela nasce: o anúncio pode estar sem vínculo com produto na primeira mensagem e ganhar o vínculo segundos depois, pela busca da A41. Se no primeiro turno a conversa tem `referral` e o produto ativo tem o portão ligado, ela entra na etapa nome. Se o produto ainda não existe, vale a pergunta genérica e o portão liga (decisão 3). Não roda na ENTRADA: o debounce de 5 a 20 s já junta "oi" + "quero saber do studio" num turno só, e o portão decide sobre o conjunto.

O turno do portão termina sem chamar o agente. Ele grava em `Turns` os tokens do verificador, e em Eventos `portao_pergunta_enviada`, `portao_reformulada`, `portao_silencio` e `portao_aberto`, com a etapa e o motivo. Opt-out, limite por conversa e mídia que não abre rodam antes do portão, como hoje. A mídia que abre (áudio transcrito, imagem descrita) entra no verificador como texto.

### As perguntas

As mensagens do portão saem com origem `sistema`, sem passar pelo agente. São mensagens de serviço dentro da janela, sem template e sem aprovação da Meta. Os textos entram em `docs/textos-fixos.md`, no tom padrão do núcleo: cordial, direto, sem emoji.

**Pergunta 1, o nome.** Quando `nomePerfil` parece nome (letras, até 3 palavras, sem emoji nem número):

> Oi! Aqui é o atendimento do {{produto}}. Posso te chamar de {{nomePerfil}}? Se preferir outro nome, é só me dizer.

Quando `nomePerfil` está vazio ou não parece nome ("🏠", "Vendas 2", "~"):

> Oi! Aqui é o atendimento do {{produto}}. Como posso te chamar?

Para usar no `nomePerfil`, só o primeiro nome, com a primeira letra maiúscula ("MARINA SOUZA" vira "Marina").

Reformulação, quando não respondeu:

> Só para eu saber como falar com você: qual nome você prefere que eu use?

**Pergunta 2, a do produto.** O texto sai da cadeia abaixo, na ordem, e o primeiro preenchido vale:

1. `AnunciosMeta.perguntaPortao`, do anúncio da atribuição ativa (decisão 2).
2. `Produtos.perguntaPortao`, do produto ativo.
3. A genérica, fixa no código.

O anúncio é lido na Meta de forma assíncrona (A41), então a primeira mensagem pode chegar antes de a pergunta do anúncio existir. Por isso a pergunta é escolhida na hora de enviar a pergunta 2, e não na primeira mensagem. O texto enviado fica gravado em `Conversas.perguntaPortao`, porque o verificador e o agente precisam saber o que foi perguntado.

> Prazer, {{nome}}! {{pergunta}}

Reformulação:

> Para eu te ajudar do jeito certo, me conta: {{pergunta}}

Perguntas propostas, a validar com o growth. Todas são abertas o bastante para soar como conversa e fechadas o bastante para o verificador julgar. Nenhuma pergunta renda: renda é a pergunta que mais afasta no começo da conversa, e o agente já a faz depois, pela `regraRenda` da persona.

| Onde | Pergunta | O que alimenta |
| --- | --- | --- |
| Genérica | Você está procurando um imóvel para morar ou para investir? | Separa o Investidor das outras personas |
| Joy Lapa | Hoje você mora de aluguel, com a família ou já tem imóvel próprio? | `moradiaAtual` e `primeiroImovel`, que as quatro personas têm em `descobrirAntesDoConvite` ou `perguntasComplementares` |
| Torre Bela Vista | Você está procurando um apartamento para morar ou para investir? | Escolha entre Investidor e as personas de moradia |
| Anúncio de trajeto (exemplo de gerada) | Hoje quanto tempo você leva para chegar no trabalho? | `trajetoAtual`, da persona de tempo de trajeto |
| Anúncio de sair do aluguel (exemplo de gerada) | Você está pensando em sair do aluguel nos próximos meses? | `moradiaAtual` e prazo |

A resposta da pergunta 2 não grava dado estruturado do lead (`DadosLead`). Ela vai para o contexto do agente como texto, com a pergunta, e o agente grava o que entender pelas tools de sempre. Assim o portão não precisa interpretar a resposta, só julgar se ela responde.

### O verificador

É uma chamada curta a um modelo pequeno (`OPENAI_MODEL_PORTAO`), com um prompt de poucas linhas, sem catálogo nem histórico. Portanto o portão **deixa de ser determinístico** como eu tinha proposto antes. "Pode sim", "me chama de Ju" e "kkk sei lá" não se separam com regra.

O nome passa primeiro por regras, e o modelo só é chamado quando elas não decidem:

- Confirmação curta ("sim", "pode", "pode sim", "claro", "isso", "ok", "👍") na etapa em que o `nomePerfil` foi oferecido: o nome é o `nomePerfil`.
- Padrões "me chama de X", "pode ser X", "meu nome é X", "sou o/a X": o nome é X.
- Uma ou duas palavras só com letras, **depois** de uma lista de exclusão: saudações ("bom dia", "oi", "olá"), risada ("kkk", "rsrs", "haha"), frases de interesse ("tenho interesse", "quero saber", "mais informações") e o texto pronto do anúncio. Sem a lista, "bom dia" viraria nome, e o lead leria "Prazer, Bom dia!". O que cai na lista conta como não respondeu, sem modelo.
- Qualquer outra coisa vai ao modelo.

A pergunta 2 sempre vai ao modelo.

Entrada do modelo: a etapa, o texto da pergunta e as mensagens do lead no turno. Saída, em JSON com schema:

```json
{ "resultado": "respondeu | pergunta_real | nao_respondeu", "nome": "Ju" }
```

- `respondeu`: a mensagem responde à pergunta, mesmo de forma curta ou torta ("moro com minha mãe", "investir talvez").
- `pergunta_real`: o lead ignorou a pergunta e falou do imóvel ou da compra ("quanto é a entrada?", "aceita FGTS?").
- `nao_respondeu`: o resto (cumprimento, emoji, texto sem sentido, assunto fora do atendimento, a mensagem pronta do anúncio repetida).

O custo esperado é de algumas centenas de tokens por chamada, contra milhares de um turno do agente com o prompt completo. O número real sai da tabela `Turns` depois do primeiro dia. Se o modelo falhar ou demorar mais que o prazo, o portão abre sem a marca de conversa real (o erro vai a favor do lead, mas não vira evento na Meta), o agente julga pela A45, e o turno grava `portao_verificador_falhou`.

### Onde as respostas ficam

- `Leads.nomePreferido`: o nome confirmado. O campo `nomeCompleto` continua sendo só o que `agendarVisita` grava, porque os templates de visita e a equipe dependem dele.
- `Conversas.perguntaPortao` e `Conversas.respostaPortao`: a pergunta 2 como foi enviada e a resposta do lead, em texto.
- O contexto do turno ganha um bloco `triagem` com o nome preferido, a pergunta e a resposta. O núcleo passa a dizer: "Se o contexto traz `triagem`, o lead já disse como quer ser chamado e já respondeu à pergunta. Não pergunte de novo. Use o nome, retome a resposta e siga para a próxima pergunta da persona." A regra atual de abertura (retomar o anúncio e pedir o nome) vale só para a conversa sem triagem.

### Chave por produto

`Produtos.portao` (`desligado` | `ligado`), começando em `desligado`. Liga produto a produto, para medir antes e depois: taxa de conversa real, de qualificação e de visita agendada por conversa iniciada, e tokens por conversa. A conversa guarda a etapa com que nasceu, então desligar a chave não muda a conversa que já está na triagem.

### Custo em conversão

Exigir duas respostas digitadas antes de falar com o agente vai fazer parte dos leads bons desistir. Não há como saber quanto sem medir. O pior caso é o lead que chega com uma pergunta concreta e recebe "posso te chamar de Marina?" em vez de resposta. É por isso que a decisão 1 recomenda abrir o portão para pergunta de verdade. A chave por produto existe para que essa perda apareça nos números antes de o portão valer para todos.

## A47. Eventos no momento da conversa real

O momento `primeira_mensagem` de `MOMENTOS_META` passa a se chamar `conversa_real`, com os mesmos nomes (`LeadSubmitted` no destino mensagens e `ViewContent` no offline). O offline segue o mesmo momento do de mensagens em todos os casos. Ele é a réplica que alimenta os públicos se o growth não conseguir montá-los com os eventos de mensagens.

Onde o evento é gravado:

1. **Na abertura do portão**, na mesma transação que grava `conversaReal` e `dataConversaReal`.
2. **No `responder`**, quando a marca fica verdadeira pela primeira vez numa conversa sem portão.
3. **Em `atribuirAnuncio`**, quando chega um anúncio novo numa conversa que já é real. A atribuição nova ganha o próprio evento, como hoje. Sem esse caso, um segundo clique de anúncio de quem já conversa ficaria sem `LeadSubmitted`.

`atribuirAnuncio` deixa de gravar o evento na primeira mensagem.

Um evento por atribuição, como hoje: o `eventId` continua `{atribuicao}:LeadSubmitted` e `{atribuicao}:offline:ViewContent`. As linhas já gravadas com o momento antigo não mudam e não duplicam, porque o banco guarda o nome do evento, e não o momento.

**Ordem dos eventos.** Numa conversa sem portão, o agente pode registrar a qualificação antes do `responder` no mesmo turno, e o `QualifiedLead` sairia antes do `LeadSubmitted`. Para evitar isso, `registrarEventoMeta` passa a gravar o `conversa_real` antes de `qualificacao` ou `visita_agendada` quando ele ainda não existe, e grava `conversaReal` e `dataConversaReal` junto. Quem qualificou ou agendou conversou de fato.

**Efeito na Meta.** O volume de `LeadSubmitted` vai cair. Esse é o objetivo, mas o growth precisa saber antes. Um conjunto de anúncios que otimize por ele volta à fase de aprendizado. Avisar o growth faz parte do deploy.

## A48. Aba Conversas e aba Triagem

**Conversas** mostra a conversa que atende a pelo menos uma destas condições:

- tem `dataConversaReal`;
- está com a equipe (`com_humano`);
- tem visita, em qualquer status.

As duas últimas regras impedem que sumam do painel, no deploy, conversas que importam e nasceram antes da marca (consequência aceita da A45). A migration também preenche `dataConversaReal` (com o `createdAt` da primeira qualificação ou da visita) nas conversas que a A45 já marcou (`conversaReal = true`, com a data da primeira mensagem do agente depois da marca, ou o `updatedAt` quando não der para saber) e nas conversas cujo lead tem `DadosLead`, `Qualificacoes` ou visita. Fora isso, as conversas antigas sem marca vão para a Triagem, onde continuam visíveis.

**Triagem** é a primeira aba do Atendimento, antes de Conversas, e mostra todas as outras conversas, da mais recente para a mais antiga, com o estado:

| Estado | Quando |
| --- | --- |
| Aguardando nome | Etapa nome, última mensagem é nossa |
| Aguardando resposta | Etapa pergunta, última mensagem é nossa |
| Parou | Duas tentativas sem resposta na etapa atual |
| Sem conversa | Portão aberto ou sem portão, e o agente não marcou como real |

Na Triagem:

- A lista e a conversa abrem como na aba Conversas, com o mesmo componente, e a aba tem os próprios filtros pelos estados acima.
- A equipe pode **liberar para o agente**, que abre o portão à mão, sem a marca de conversa real, e grava o evento de auditoria com ator humano. O agente julga a conversa pela A45. Serve para o lead que respondeu e o verificador errou. Permissão: `conversas.assumir`, a mesma de assumir.
- A equipe pode assumir a conversa, como hoje. Assumir conta como conversa com a equipe e leva a conversa para a aba Conversas.
- Não há aviso nem número na aba. Uma conversa na triagem nunca espera a equipe.
- Os indicadores do dia ganham "na triagem hoje" e "liberadas pelo portão hoje", para acompanhar a taxa de passagem.

A conversa que passa a ser real sai da Triagem e entra em Conversas na leitura seguinte da lista.

## O que muda em outros documentos

- **`docs/plan/schema-fase-1.md`:** `Conversas.etapaPortao` (enum `pendente`, `nome`, `pergunta`, `aberto`; a conversa nova nasce `pendente`, o primeiro `rodarTurno` decide entre `nome` e `aberto`, e a migration põe `aberto` nas que já existem), `Conversas.tentativasPortao`, `Conversas.perguntaPortao`, `Conversas.respostaPortao`, `Conversas.dataConversaReal`, `Leads.nomePreferido`, `Produtos.portao`, `Produtos.perguntaPortao`, `AnunciosMeta.perguntaPortao`. Novos tipos de evento de auditoria do portão.
- **`docs/textos-fixos.md`:** as duas versões da pergunta 1, a reformulação do nome, o invólucro e a reformulação da pergunta 2 e a pergunta genérica.
- **`packages/agent/prompts/nucleo.md`:** o bloco `triagem` no contexto e a abertura condicionada a ele.
- **`docs/plan/plano-desenvolvimento-fase-1.md`:** A46, A47 e A48 na tabela de lacunas da etapa em que entrarem, e a A43 atualizada (o `LeadSubmitted` deixa de ser "na primeira mensagem").

## Testes primeiro

- [ ] Portão, com o verificador falso: conversa nova de produto com portão nasce na etapa nome. A primeira mensagem recebe a pergunta 1 sem chamar o agente. Resposta válida grava `nomePreferido` e envia a pergunta 2. Resposta válida à pergunta 2 abre o portão, grava `conversaReal` e `dataConversaReal` e roda o agente no mesmo turno. Duas tentativas sem resposta deixam a conversa em silêncio na etapa. Mensagem nova depois do silêncio retoma da etapa, com as tentativas zeradas.
- [ ] Regras do nome: confirmação curta, "me chama de X", nome solto, e `nomePerfil` vazio ou com emoji, que muda o texto da pergunta 1.
- [ ] Cadeia da pergunta 2: anúncio, produto e genérica. O anúncio lido depois da primeira mensagem já vale na pergunta 2.
- [ ] Pergunta de verdade abre o portão (decisão 1). Falha do verificador abre o portão e grava o evento.
- [ ] Opt-out e limite por conversa antes do portão. Produto com portão desligado e conversa que já existia seguem como hoje.
- [ ] Eventos: nenhum `LeadSubmitted` ou `ViewContent` na primeira mensagem. Os dois saem na abertura do portão, no primeiro `responder` com a marca (sem portão) e no anúncio novo de conversa já real. Marca que volta a falso e fica verdadeira de novo não grava outro. Qualificação antes da marca grava o `conversa_real` antes do `QualifiedLead`.
- [ ] Listas do painel: Conversas e Triagem dividem as conversas sem sobra nem repetição, pelas regras da A48. Liberar para o agente exige `conversas.assumir`.
- [ ] Evals: casos de abertura com o bloco `triagem` no contexto. O agente não pede o nome de novo e retoma a resposta.

## Decisões em aberto

1. **Lead que ignora a pergunta e pergunta algo concreto.** Você pediu que a pessoa tenha que digitar as respostas. Recomendo uma exceção: quando o verificador classifica a mensagem como `pergunta_real`, o portão abre, o agente responde, e o bloco `triagem` diz ao agente o que ficou sem resposta, para ele perguntar o nome no fluxo normal. Sem essa exceção, o lead com mais intenção é justamente o que recebe um formulário no lugar de uma resposta.
2. **Pergunta por anúncio gerada por modelo.** Proposta: na sincronização (A41), um modelo lê o texto, o título e o CTA do anúncio e escreve a `perguntaPortao` e o `gancho` do anúncio. O `gancho` hoje é lido pelo contexto e usado pelo núcleo na abertura, mas nunca é preenchido, nem pela sincronização nem pelos arquivos do catálogo. Recomendo começar só com a pergunta por produto, escrita e revisada pela equipe, e deixar a gerada para uma segunda fase com revisão antes do uso: um texto que sai para o lead sem ninguém ler é um risco de tom e de promessa.
3. **Conversa sem anúncio.** Recomendo que o portão valha só para a conversa que nasce com `referral`. O lead que chega sem anúncio (pelo site, por indicação, pelo número salvo) tende a ter mais intenção, e é pouco volume.
4. **Duas perguntas ou uma.** Cada pergunta é uma volta a mais em que o lead pode sumir. Uma alternativa é fazer só a pergunta 2, com o nome do perfil, e deixar a confirmação do nome para o agente. Recomendo começar com as duas, que foi o que você pediu, e comparar com a versão de uma pergunta num segundo produto se a taxa de passagem vier baixa.
5. **Nome da aba.** Proposta: "Triagem". Alternativas: "Entrada" e "Novos contatos".
