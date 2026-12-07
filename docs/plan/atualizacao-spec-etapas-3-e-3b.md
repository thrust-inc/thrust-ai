# Atualização da spec: etapas 3 e 3B

Texto para levar à "Especificação do módulo de atendimento (Fase 1)". Reúne o que as etapas 3 e 3B do [plano](plano-desenvolvimento-fase-1.md) mudaram em relação ao que a spec descreve. Cada seção diz a que parte da spec se aplica. As lacunas citadas (A14, A21 e as demais) estão detalhadas no plano.

## Contrato das tools

O agente tem 13 tools. Duas não estavam na spec:

| Tool | O que faz | Parâmetros | Retorno |
| --- | --- | --- | --- |
| `consultarProduto` | Consulta um tema do produto, ou o preço de uma planta. | `tema` ou `planta`, e `produtoId` (opcional: vale o produto ativo). | Com `tema`: os itens do tema, sem os internos. Com `planta`: o valor que vale para o lead, ou o que falta saber dele antes do preço. |
| `marcarQualificado` | Marca o interesse real do lead no produto, ou desfaz a marcação quando aparece sinal de curiosidade. | `interesse` (`real` ou `curiosidade`), `sinais` e `produtoId` (opcional). | O status da qualificação. Recusa `real` quando a compatibilidade não está atendida. |

Regras que valem para as duas:

- `consultarProduto` nunca devolve item interno nem código de categoria. O item em branco volta como "sem resposta", e o agente diz que o atendente do produto confirma.
- O item com exposição `com_renda` só sai depois que o lead informou a renda. Antes disso a consulta devolve que falta a renda.
- Os sinais de `marcarQualificado` são `prazo`, `recursos`, `motivacao`, `decisao`, `perguntas_comprador` e `visita`. Eles ficam guardados quando a marcação sai.

`registrarQualificacao` mudou:

- aceita a renda em reais (`rendaMensal`), em salários mínimos (`rendaSalariosMinimos`) ou por faixa do produto (`faixaRenda`);
- avisa em `marcacaoRemovida` quando um dado novo apaga a marcação.

## Matriz de perfis

| Tool | Qualificar e agendar | Pós-visita |
| --- | --- | --- |
| `responder` | sim | sim |
| `encerrarConversa` | sim | sim |
| `consultarProduto` | sim | sim |
| `buscarProdutos` | sim | sim |
| `obterJanelaVisitas` | sim | sim |
| `agendarVisita` | sim | sim |
| `transferirParaHumano` | sim | sim |
| `definirPerfilComprador` | sim | não |
| `enviarMidia` | sim | não |
| `registrarQualificacao` | sim | não |
| `marcarQualificado` | sim | não |
| `registrarResultadoVisita` | com visita passada | sim |
| `alterarVisita` | com visita futura | não |

## Qualificação

Lead qualificado é quem tem renda compatível com o produto e interesse real de comprar.

- **Compatibilidade:** conferida pelo sistema, com os critérios de qualificação do produto. A recusa da renda não reprova.
- **Interesse real:** julgado pelo agente, pelos sinais acima. Ele marca quando há pelo menos dois sinais, um deles prazo, recursos ou motivação. Sem renda declarada, recursos ou prazo precisam estar entre eles.
- **Curiosidade:** um sinal explícito de curiosidade pesa mais que o engajamento. O agente não marca, ou desfaz a marcação, e só marca de novo diante de um interesse novo.
- **Enquadramento (A21):** a faixa de renda e o uso pretendido dão as categorias de unidade em que o lead pode comprar. O resultado vai para a ficha do atendente do produto e nunca para o lead.
- **Requisitos:** o agente não diz ao lead o que é avaliado para encaminhar, os requisitos do produto nem o que falta para ele ser atendido.

## Troca de informação pelo preço (A29)

O agente responde direto o que é geral: endereço, lazer, plantas e áreas, estágio da obra e o preço "a partir de" do produto. O preço de uma planta ele dá em troca de informação do lead.

O que o lead precisa ter informado antes do preço de uma planta:

| Situação do produto | O que é exigido |
| --- | --- |
| A planta tem unidade em categoria com teto de renda | A renda |
| O produto declara o que exige (`precoPlantaExige`) | O que estiver declarado, com a renda por último |
| Nenhuma das duas | Pelo menos uma informação sobre a compra |

Conduta do agente:

1. Se o lead pergunta o preço sem dizer a planta, o agente dá o "a partir de", diz que o valor varia conforme a planta, diz quais plantas existem e pergunta qual ele procura.
2. Com a planta escolhida, diz que precisa de mais detalhes e faz até duas perguntas leves, uma por mensagem, que não pedem a renda.
3. Se a renda não aparecer, pergunta a renda, dizendo que não é obrigatório responder e que pode ser um valor aproximado, uma faixa ou em salários mínimos.
4. Se o lead não informar, diz que com o que tem não consegue informar esse valor, e segue o atendimento.

O agente não diz que o valor muda com a renda nem cita faixas de renda. O sistema devolve só o preço que vale para o lead.

## Catálogo

- **Tipologias (A29, A30):** uma tipologia por planta, área e categoria, com `areaM2`, `categoria`, `precoMin` e `vagas`. Saem `areaMinM2` e `areaMaxM2` da tipologia e `precoMin` da categoria.
- **Sem status por item (A24):** item preenchido vale; item em branco não tem resposta. O produto só fica ativo quando está completo.
- **Exposição:** além de proativo, reativo e interno, existe `com_renda`, para o item que só vale para parte das unidades e por isso espera a renda do lead.
- **Resumo do produto:** vai no contexto de cada turno com as plantas, as áreas e os assuntos reservados, sem preço de planta, categoria, vaga nem teto de renda.
- **Assuntos reservados:** o produto declara o que o agente precisa saber e não diz ao lead (`assuntosReservados`): o que saber, o que dizer no lugar e os termos vetados. No Torre Bela Vista, são as categorias de unidade, que o agente não nomeia nem depois da renda.
- **Um tema por assunto:** o tema de um fato ou de uma objeção que trata do assunto de uma política usa o nome da política.
- **Produtos fictícios:** o Jardim Aurora e o Mirante do Rio são massa de teste e não entram no catálogo.

## Contexto do turno e histórico

- **Contexto (A14):** últimas 40 mensagens, mais um bloco com os dados do lead, as qualificações e as visitas.
- **Consultas no histórico (A28):** as chamadas de `consultarProduto` e `buscarProdutos` dos turnos anteriores entram no histórico, com o resultado.
- **Política com instrução da persona (A26):** quando a persona tem instrução sobre uma política, o contexto traz a política junto, mesmo que ela seja reativa.
- **Nome do lead:** o nome do perfil do WhatsApp não vai ao modelo. O contexto traz só o nome completo, que o agente confirma para agendar.
- **Atendente do produto:** o agente chama a pessoa que continua o atendimento pelo nome que o produto define (`rotuloAtendente`) e a apresenta na primeira vez que a cita.

## Runtime do agente

- **Texto fora de `responder` (A27):** o lead não recebe. O runtime registra o texto e volta ao modelo uma vez, avisando que a mensagem não foi enviada.
- **Assunto reservado na resposta:** a mensagem ao lead que traz um termo vetado do produto é recusada (`assunto_reservado`), com a orientação de reescrever.
- **Consulta antes da resposta:** a consulta ao produto feita depois de responder é recusada, e a resposta escrita na mesma ida da consulta também, para o agente escrevê-la depois de ler o resultado.

## Evals

As evals rodam no Torre Bela Vista, nas suítes de regras duras, qualificação, agendamento, núcleo agnóstico, marcação removida, curiosidade e estilo. Um caso pode partir de um estado inicial: a conversa anterior é roteirizada e passa pelo mesmo caminho dos turnos reais.

## Persona

A persona continua chegando ao agente pelo anúncio de origem. Sem anúncio identificado, vale a persona padrão do produto. O agente a trata como hipótese da campanha e registra a persona que a conversa mostra com `definirPerfilComprador`.
