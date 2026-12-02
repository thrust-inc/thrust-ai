# Pedidos da etapa 1 (C1, C2, B9, C3, C7, C11)

Rascunhos das duas mensagens que saem na etapa 1. São os insumos que mais podem atrasar o plano. Ver [plano de desenvolvimento](plano-desenvolvimento-fase-1.md#chaves-e-acessos-a-pedir-ao-grupo).

| Pedido | Para | Precisa chegar antes da | Status |
| --- | --- | --- | --- |
| Acessos de staging (C1) | Grupo | Etapa 4 | A enviar |
| Acessos de produção (C2) | Grupo | Etapa 5 | A enviar |
| Decisões sobre o material do Torre Bela Vista, a começar pelos critérios de qualificação (B9) | Time negocial | Etapa 3 | A enviar |
| Pendências de dados do Torre Bela Vista (C11) | Time negocial | Go-live | A enviar |
| Formato da ficha dos próximos produtos (C7) | Time negocial | Próximo produto | A enviar |
| Textos dos templates e dos avisos fixos (C3, A16) | Time negocial | Etapa 4 | A enviar |

A ficha do produto real (C10) chegou com o material do Torre Bela Vista. O nome do agente é opcional: sem resposta, ele se apresenta como assistente virtual, sem nome.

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

Enviar junto o [mapa de ingestão](../mapa-ingestao-torre-bela-vista.md), que traz as divergências (seção 4) e as pendências (seção 5) em detalhe.

> **Assunto:** Agente de WhatsApp: decisões e dados que faltam do Torre Bela Vista
>
> Olá! Recebemos o material do Torre Bela Vista e já organizamos tudo para o agente. Separamos o que é comportamento do agente, igual para todo produto, do que é do empreendimento e de cada persona. O mapa em anexo mostra essa separação. Para seguir, precisamos de:
>
> 1. **Decisões sobre o material.** O playbook, os roteiros e os documentos dos agentes divergem em alguns pontos, e o mapa traz a nossa recomendação para cada um (seção 4). O mais urgente é a definição de lead qualificado: quem vai financiar e prefere não informar a faixa de renda pode agendar a visita? Nossa proposta é que sim, com o enquadramento a confirmar pelo especialista. Também precisamos saber se a idade é mesmo necessária no Torre Bela Vista.
> 2. **Dados pendentes do Torre Bela Vista** (seção 5). Os dois primeiros travam o início do atendimento: a janela e a duração das visitas como compromisso da operação, e o preço "a partir de" por tipologia e por categoria. Depois: o texto da convenção sobre locação por temporada, portaria 24h, condomínio e IPTU de referência, regras da sauna e do mirante, distâncias e nomes oficiais das áreas comuns, quais unidades têm vaga e os ganchos de cada criativo. Enquanto um dado não vem, o agente não afirma nada sobre ele e diz que o especialista confirma.
> 3. **Formato dos próximos produtos.** Vamos enviar um modelo de ficha com as partes do produto, das personas e dos anúncios. Se os próximos produtos vierem nesse formato, eles entram sem retrabalho.
> 4. **Textos dos templates**, que a Meta precisa aprovar antes do uso: confirmação da visita (24 h antes), lembrete (2 h antes) e as duas perguntas de "como foi a visita?". Também os textos fixos do sistema: a pergunta que confirma o opt-out (pedindo para o lead responder "sim"), a mensagem final do opt-out e o aviso pedindo para o lead aguardar quando ele manda mensagens demais. Os lembretes do playbook servem de ponto de partida.
>
> Opcional: se quiserem um nome para o agente, é só nos dizer. Sem nome, ele se apresenta como assistente virtual.
>
> Obrigado!
