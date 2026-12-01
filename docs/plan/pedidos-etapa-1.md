# Pedidos da etapa 1 (C1, C2, C10)

Rascunhos das duas mensagens que saem na etapa 1. São os insumos que mais podem atrasar o plano. Ver [plano de desenvolvimento](plano-desenvolvimento-fase-1.md#chaves-e-acessos-a-pedir-ao-grupo).

| Pedido | Para | Precisa chegar antes da | Status |
| --- | --- | --- | --- |
| Acessos de staging (C1) | Grupo | Etapa 4 | A enviar |
| Acessos de produção (C2) | Grupo | Etapa 5 | A enviar |
| Ficha do produto real, critérios, textos dos templates e nome do agente (C10) | Time negocial | Etapa 3 (ficha e nome) e etapa 4 (templates) | A enviar |

## Mensagem ao grupo

> **Assunto:** Acessos da Meta para o agente de WhatsApp da Thrust (staging e produção)
>
> Olá! Estamos desenvolvendo o agente de atendimento por WhatsApp da Thrust, que vai receber os leads dos anúncios com Click-to-WhatsApp. Como a conta de negócios, os números e o app da Meta são de vocês, precisamos de dois conjuntos de acessos: um para **staging**, que usamos para testar com um número de teste, e outro para **produção**. O de staging é o mais urgente.
>
> Para cada ambiente:
>
> 1. ID da conta do WhatsApp Business (WABA).
> 2. Phone number ID do número do agente. Em staging, um número de teste.
> 3. Token de acesso permanente de um system user, com permissão de mensagens (`whatsapp_business_messaging`), de gestão da WABA (`whatsapp_business_management`) e da Conversions API.
> 4. App secret do app da Meta, para validarmos a assinatura `X-Hub-Signature-256` do webhook.
> 5. Cadastro do nosso webhook no app: vamos enviar a URL de callback e o verify token de cada ambiente. O campo assinado é `messages`, e o app precisa estar inscrito na WABA.
> 6. ID do dataset da Conversions API dedicado a esse número, ou permissão para criá-lo pela WABA.
> 7. Acesso ao Events Manager desse dataset, ou um `test_event_code`, para validarmos os eventos antes da produção.
> 8. Quem submete os templates para aprovação: nós, pela API com o token acima, ou vocês.
> 9. Se for possível, leitura da conta de anúncios (Marketing API), para ligarmos cada lead ao anúncio de origem pelo `source_id`.
>
> Só para produção:
>
> 10. Confirmação do limite de mensagens iniciadas pela empresa (fora da janela de 24 h) do portfólio, que é compartilhado com outros números. Prevemos cerca de 1.500 leads por mês.
>
> Por último, quem é o contato técnico de vocês para resolvermos problemas de acesso?
>
> Os segredos ficam guardados nos secrets da nossa hospedagem e nunca no repositório de código. Obrigado!

## Mensagem ao time negocial

> **Assunto:** O que precisamos para o agente de WhatsApp: ficha do produto, critérios, templates e nome
>
> Olá! O agente de WhatsApp está em desenvolvimento. Para ele atender com dados reais, precisamos de quatro itens:
>
> 1. **Ficha de 1 produto real**, o do piloto: dados do empreendimento, tipologias com preço, área e disponibilidade, diferenciais, respostas às objeções mais comuns, o que o agente não pode afirmar e as janelas de visita (dias e horários). Vamos enviar uma planilha modelo com uma aba para cada parte.
> 2. **Critérios de qualificação desse produto** (decisão 1): renda mínima, financiamentos aceitos, regiões atendidas e prazo máximo. São esses valores que definem quem é qualificado e é repassado à incorporadora.
> 3. **Nome do agente** (decisão 4), para a persona e para ele se apresentar.
> 4. **Textos dos templates** (decisão 3), que a Meta precisa aprovar antes do uso: confirmação da visita (24 h antes), lembrete (2 h antes) e as duas perguntas de "como foi a visita?". Também os textos fixos do sistema: a pergunta que confirma o opt-out (pedindo para o lead responder "sim"), a mensagem final do opt-out e o aviso pedindo para o lead aguardar quando ele manda mensagens demais.
>
> A ficha, os critérios e o nome são os mais urgentes: entram no prompt do agente e nos testes. Os templates podem vir logo depois, porque a aprovação da Meta leva alguns dias.
>
> Obrigado!
