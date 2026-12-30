# Textos dos templates e dos avisos fixos (C3, A16, B8)

Textos que o agente não escreve: os templates, que a Meta aprova antes do uso, e os avisos fixos que o DOMAIN envia. Valem para todo produto. O que muda de um produto para outro entra por variável.

Regras usadas na redação:

- Nenhum texto traz o nome do agente (C10). Assim, um nome que chegue depois não pede nova aprovação da Meta.
- Os templates tratam só da visita já agendada, sem oferta nem argumento de venda, para ficarem na categoria utilidade.
- Nenhuma variável fica no começo nem no fim do corpo, e não há duas variáveis seguidas. A Meta recusa as duas coisas.
- Sem emoji, em tom cordial e direto. Esse é o tom padrão do núcleo quando não há persona.
- Os nomes das variáveis seguem o formato de parâmetros nomeados da Meta.

## Templates

Os textos abaixo são os submetidos à Meta. O código não guarda nenhum deles: o worker lista os templates da conta na Meta, na subida e a cada 5 minutos, e grava nome, texto, categoria e status de aprovação na tabela Templates. O Agendador monta a mensagem a partir da linha com `statusAprovacao` igual a `aprovado`.

Para mudar um texto, basta criar o template novo na Meta, sem deploy:

- A `finalidade` sai do nome: `visita_confirmacao`, `visita_lembrete`, `visita_verificacao_1` e `visita_verificacao_2`. Template com outro nome fica na tabela com finalidade `outra`, e o Agendador não o usa.
- A versão nova de um texto leva o sufixo `_v2`, `_v3` e assim por diante, porque a Meta bloqueia por 30 dias o nome de um template apagado. Entre aprovados da mesma finalidade, vale o de versão mais alta.
- O template só pode usar as variáveis da tabela abaixo, como parâmetros nomeados. Com qualquer outra, o Agendador não envia e registra `envio_visita_sem_template` em Eventos.
- O template que sai da Meta fica na tabela como `removido`.

Idioma `pt_BR`, categoria `UTILITY`. Os quatro saem fora da janela de 24 h e, dentro dela, quando a conversa está `com_humano`, porque aí o agente não fala. Com a janela aberta e a conversa com o agente, o Agendador cria um Turn, e o agente escreve a mensagem.

### Variáveis

| Variável | Valor | Exemplo |
| --- | --- | --- |
| `nome` | Primeiro nome do lead, tirado de `nomeCompleto` (gravado por `agendarVisita`) | Marina |
| `produto` | `Produtos.nome` | Torre Bela Vista |
| `data` | Dia da visita no fuso do produto, por extenso e sem o ano | sábado, 12 de dezembro |
| `hora` | Hora da visita no fuso do produto | 15h |
| `endereco` | Local da visita (`enderecoVisita` do produto, como o stand de vendas) ou, quando vazio, logradouro, número e bairro do produto | Rua Dona Maria Paula, 184, Bela Vista |
| `atendente` | `rotuloAtendente` da persona, ou o do produto | especialista do empreendimento |

Como `agendarVisita` exige o nome completo, toda visita tem `nome`.

### `visita_confirmacao`: 24 h antes

> Olá, {{nome}}! Passando para confirmar sua visita ao {{produto}} amanhã, {{data}}, às {{hora}}.
>
> O endereço é {{endereco}}. Você confirma?

Botões de resposta rápida: **Confirmo** e **Preciso remarcar**. O pipeline lê o botão como texto (A9), e o agente segue a conversa a partir dele: confirma, ou chama `alterarVisita`.

### `visita_lembrete`: 2 h antes

> Oi, {{nome}}! Sua visita ao {{produto}} é hoje, às {{hora}}.
>
> O endereço é {{endereco}}, e quem vai te receber é o {{atendente}}. Se surgir algum imprevisto, é só responder esta mensagem.

Sem botões.

### `visita_verificacao_1_v2`: 1 h depois do horário

> Oi, {{nome}}! Sua visita ao {{produto}} estava marcada para hoje. Ela aconteceu?
>
> Se não deu para ir, é só responder esta mensagem que marcamos outro horário.

Sem botões. O texto só pergunta se a visita aconteceu: a primeira versão pedia a opinião do lead ("conta para a gente o que achou"), e a Meta a classificou como marketing. A impressão do lead vem na conversa com o agente, depois da resposta, e vai para ResultadosVisita.

### `visita_verificacao_2`: dia seguinte, às 10h

> Olá, {{nome}}! Ontem era o dia da sua visita ao {{produto}}.
>
> Conseguiu ir? Queremos saber o que achou. Se não deu, podemos marcar outro horário.

Sem botões. Sai só se a primeira verificação ficou sem resposta.

## Avisos fixos

Enviados pelo DOMAIN, sem passar pelo agente, com origem `sistema` (A16) ou `fallback`. Ficam no código, numa constante por aviso.

| Aviso | Quando sai | Origem | Texto |
| --- | --- | --- | --- |
| Confirmação do opt-out | Palavra-chave de opt-out ou `encerrarConversa` com motivo `opt_out` (B7) | `sistema` | Você quer parar de receber mensagens por aqui? Responda *sim* para confirmar. Se foi engano, é só continuar a conversa. |
| Opt-out aplicado | O lead confirma o opt-out | `sistema` | Pronto, você não vai mais receber mensagens nossas por aqui. Se mudar de ideia, é só escrever. |
| Limite por conversa | 31ª mensagem do lead na mesma hora; sai uma vez | `sistema` | Recebi muitas mensagens em pouco tempo e vou fazer uma pausa nas respostas. Daqui a pouco é só me escrever de novo que eu continuo. |
| Turno falho | Turno de mensagem do lead que termina em falhou, com a janela aberta | `fallback` | Tive um problema para responder agora. Pode me mandar sua última mensagem de novo? |
| Mídia que não abre | Download ou leitura da mídia falhou | `fallback` | Não consegui abrir o arquivo que você enviou. Pode mandar de novo ou me contar por texto? |

## Portão de triagem (A46)

> **Removido em 22/12/2026.** O portão saiu com os [modelos de atendimento](plan/modelos-de-atendimento.md), e estes textos não são mais enviados. A seção fica como registro.

Enviados pelo DOMAIN antes de o agente entrar, com origem `sistema`. Ficam em `packages/domain/src/portao/textos.ts`. **As perguntas não estão no código:** a do produto fica em `Produtos.perguntaPortao` e vem do arquivo do catálogo, e a geral, da conversa sem produto, fica em `WaAccounts.perguntaPortao`. Depois de dois-pontos, a pergunta começa com minúscula.

| Mensagem | Quando sai | Texto |
| --- | --- | --- |
| Pergunta 1 | Primeira mensagem do lead | Oi! Aqui é o atendimento do {{produto}}. Para eu te ajudar do jeito certo, me conta: {{pergunta}} |
| Pergunta 1, sem produto | O mesmo, na conversa sem produto ativo | Oi! Para eu te ajudar do jeito certo, me conta: {{pergunta}} |
| Pergunta 1, de novo | O lead não respondeu | Só para eu entender o que você procura: {{pergunta}} |
| Pergunta 2 | Respondeu à primeira, e o nome do perfil parece nome | Entendi! Posso te chamar de {{nomePerfil}}? Se preferir outro nome, é só me dizer. |
| Pergunta 2, aberta | O mesmo, com o perfil vazio ou que não parece nome | Entendi! E como posso te chamar? |
| Pergunta 2, de novo | O lead não respondeu | Só para eu saber como falar com você: qual nome você prefere que eu use? |

Quando o nome já é conhecido, "Oi!" vira "Oi, {{nome}}!".

A resposta padrão para vídeo, documento e figurinha (A9) não está aqui: quem responde é o agente, a partir do marcador "[o lead enviou um vídeo]".
