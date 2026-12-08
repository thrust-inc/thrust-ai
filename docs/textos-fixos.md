# Textos dos templates e dos avisos fixos (C3, A16, B8)

Textos que o agente não escreve: os templates, que a Meta aprova antes do uso, e os avisos fixos que o DOMAIN envia. Valem para todo produto. O que muda de um produto para outro entra por variável.

Regras usadas na redação:

- Nenhum texto traz o nome do agente (C10). Assim, um nome que chegue depois não pede nova aprovação da Meta.
- Os templates tratam só da visita já agendada, sem oferta nem argumento de venda, para ficarem na categoria utilidade.
- Nenhuma variável fica no começo nem no fim do corpo, e não há duas variáveis seguidas. A Meta recusa as duas coisas.
- Sem emoji, em tom cordial e direto. Esse é o tom padrão do núcleo quando não há persona.
- Os nomes das variáveis seguem o formato de parâmetros nomeados da Meta.

## Templates

Os textos abaixo estão no código, em `packages/domain/src/agendador/templates.ts`: mudar um deles aqui ou lá pede nova aprovação da Meta. Em Templates, a `finalidade` é `confirmacao`, `lembrete`, `verificacao_1` ou `verificacao_2`, e o Agendador só usa o template com `statusAprovacao` igual a `aprovado`.

Idioma `pt_BR`, categoria `UTILITY`. Os quatro saem só fora da janela de 24 h. Dentro dela, o Agendador cria um Turn, e o agente escreve a mensagem.

### Variáveis

| Variável | Valor | Exemplo |
| --- | --- | --- |
| `nome` | Primeiro nome do lead, tirado de `nomeCompleto` (gravado por `agendarVisita`) | Marina |
| `produto` | `Produtos.nome` | Torre Bela Vista |
| `data` | Dia da visita no fuso do produto, por extenso e sem o ano | sábado, 12 de dezembro |
| `hora` | Hora da visita no fuso do produto | 15h |
| `endereco` | Logradouro, número e bairro do produto | Rua Dona Maria Paula, 184, Bela Vista |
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

### `visita_verificacao_1`: 1 h depois do horário

> Oi, {{nome}}! E aí, como foi a visita ao {{produto}}?
>
> Conta para a gente o que achou. Se não deu para ir, também é só avisar que marcamos outro horário.

Sem botões: a resposta livre traz a impressão do lead, que vai para ResultadosVisita.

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

A resposta padrão para vídeo, documento e figurinha (A9) não está aqui: quem responde é o agente, a partir do marcador "[o lead enviou um vídeo]".
