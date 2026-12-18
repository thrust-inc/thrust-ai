# Modelo de atendimento MCMV: como ligar o blueprint no agente

Os produtos do Minha Casa, Minha Vida (MCMV) passam a ser atendidos pelo blueprint de conversão. É uma regra de negócio já decidida pelo diretor comercial: o agente segue o blueprint à risca, com o tom, a forma, a ordem e as frases dele. O texto completo está em [blueprint-mcmv.md](blueprint-mcmv.md), cópia da versão 8 do [artefato](https://claude.ai/artifact/Vyzc6YoRJYiQwPDVa1zybB).

Este documento diz como encaixar isso no agente sem mexer no que vale para os outros produtos.

## Três camadas

```
Núcleo (prompts/nucleo.md)                 vale para todo produto
  └─ Modelo de atendimento (novo)          vale para um tipo de produto: "mcmv"
       └─ Produto (catálogo + base)        vale para um produto: Joy Lapa, os outros lançamentos
```

1. **Núcleo.** Continua igual e sem citar produto. Vale em tudo o que o modelo não define.
2. **Modelo de atendimento.** Camada nova. O modelo `mcmv` traz o blueprint: a Laura, o tom em prosa, as oito etapas na ordem, o caminho de quem vem do formulário, as objeções, os desvios, as retomadas e a frase de passagem. Todo produto MCMV usa o mesmo modelo.
3. **Produto.** O catálogo e a base de conhecimento de cada lançamento. Preenchem os colchetes do blueprint: `[empreendimento]`, `[bairro]`, `[data]`, `[total]`, `[entrada]`, `[endereço]`, `[linha]` e o que tem perto. O produto não muda o jeito de conversar.

**Precedência.** O produto dá os dados. O modelo decide como falar e conduzir. O núcleo vale onde o modelo não diz nada. Quando os dois divergem, vale o modelo, e o arquivo do modelo diz isso na primeira linha. As regras duras continuam iguais nos três: não se passar por pessoa, não prometer crédito, não aceitar documento, não inventar dado.

## Como o núcleo aciona o modelo

1. **Campo no produto.** `produto.modeloAtendimento: "padrao" | "mcmv"` no arquivo do catálogo (`CargaProduto`, em `catalogo/arquivo.ts`). Sem o campo, vale `padrao`, e nada muda para o Torre Bela Vista. Quem diz se um produto é MCMV é o comercial.
2. **Arquivo do modelo.** `packages/agent/prompts/modelos/mcmv.md`, lido na subida como o núcleo. Tem versão própria pelo mesmo hash de blob (`mcmv@1a2b3c4`), gravada em Turns e nas evals ao lado de `nucleo@...`.
3. **Montagem.** As instruções do turno passam a ser o núcleo seguido do modelo do produto ativo. O modelo entra logo depois do núcleo, antes do histórico, para o cache por prefixo continuar valendo em cada modelo. O contexto do turno ganha `modeloAtendimento`, para o agente e as evals saberem qual está ligado.
4. **Sem produto ativo.** Vale só o núcleo. O modelo entra no turno em que o produto MCMV fica ativo: pelo anúncio, pelo formulário ou pela busca.

## O que o modelo muda no núcleo

O `mcmv.md` lista estes pontos de forma explícita, para o agente não ter de adivinhar qual regra vale.

| Assunto | Núcleo hoje | Modelo MCMV |
|---|---|---|
| Ordem | Critérios, sem ordem obrigatória | As oito etapas na ordem: chegada, moradia, renda e regras, convite, horário, lembretes, visita, pós-visita |
| Abertura | Portão ou retomada do anúncio | A Laura se apresenta pelo nome e pergunta o nome, sem “que alegria” |
| Assistente virtual | Diz se perguntarem | Igual: só se perguntarem, e nunca diz que é uma pessoa |
| Tom | Cordial e direto | Prosa animada, frases completas, no máximo um emoji |
| Renda | Pergunta aberta, sem faixas, depois das outras | Explica o motivo e oferece a lista de faixas do programa |
| Enquadramento | Não comenta | Depois das regras, diz que a pessoa se encaixa no programa, sem prometer aprovação |
| Dúvidas | Responde o que o lead perguntar | Também oferece as três dúvidas mais comuns em botões, em vez de perguntas abertas |
| Preço | Exige o que está em `precoPlantaExige` | Valor inicial e entrada no convite, depois da renda e das regras |
| Agendamento | O agente oferece horários e agenda | A Laura pergunta dia e período e transfere ao consultor, que confirma a hora |
| Pedido de pessoa | Lead não qualificado responde mais perguntas | Transfere na hora |
| Passagem | “Alguém da equipe assume”, sem prazo | “Vou te transferir para um consultor aqui mesmo na conversa”; no pedido de pessoa, “em até 5 minutos” |
| Visita | Visita ao decorado | Conhecer o apartamento e fazer a análise de crédito |
| Retomadas | Até 3 nudges, a cada 2 h, na janela de 24 h | Retomadas em 1, 3 e 7 dias |
| Lembrete da véspera | Confirma a visita | Também recomenda levar os documentos, e diz para ir mesmo se faltar algum |

## O que precisa de código

O prompt sozinho não cobre tudo. Estes itens pedem mudança no DOMAIN, no canal ou nos templates.

1. **Botões e listas na saída.** A tool `responder` ganha `botoes` (até 3, com até 20 caracteres) e `lista` (até 10 itens, com até 24 caracteres). O canal envia a mensagem `interactive` da Meta. A leitura dos cliques já existe em `channel/src/whatsapp/leitura.ts`.
2. **Agendamento pelo consultor.** No modelo `mcmv`, o agente não chama `agendarVisita`. Registra dia e período e chama `transferirParaHumano` com um motivo novo, `confirmar_horario`. O consultor confirma pelo painel e a visita entra na agenda, com os lembretes de sempre.
3. **Novos motivos de passagem.** Além de `pediu_humano` e `reclamacao`: `confirmar_horario` e `regra_programa`, este para imóvel ou subsídio anterior, renda acima do teto, nome negativado, crédito recusado e investidor. A mensagem leva sempre a frase do consultor.
4. **Pedido de pessoa sem qualificação.** Se houver trava no DOMAIN, ela não vale no modelo `mcmv`.
5. **Formulários.** Cadastro por produto no catálogo, por exemplo `formularios: [{ nome: "Feirão Joy Lapa", traz: [...], naoTraz: ["nome", "imovelProprio", "subsidioAnterior"] }]`. O agente identifica o formulário pela mensagem pronta, registra o que ela traz com `registrarQualificacao` e pergunta só o que falta. Quem passa do teto de renda não chega ao agente, porque o formulário trava antes da conversa; por isso o agente não confere a renda de novo. A mensagem do Feirão Joy Lapa está no blueprint como exemplo.
6. **Subsídio anterior.** Campo de qualificação novo, `subsidioAnterior`, e requisito impeditivo como o `imovelProprio` que o Joy Lapa já usa.
7. **Previsão de entrega.** Campo novo no produto, para o `[data]` das falas.
8. **Templates.** O lembrete da véspera do MCMV, com a recomendação de documentos, e as retomadas de 1, 3 e 7 dias, que saem fora da janela de 24 horas. As retomadas são de marketing na Meta, e a aprovação leva tempo: vale submeter cedo. Os textos do blueprint não levam o nome da Laura nem emoji, então seguem a regra de `textos-fixos.md`.
9. **Retomadas no Agendador.** No modelo `mcmv`, os nudges de 2 h dão lugar às retomadas de 1, 3 e 7 dias.
10. **Resumo para o corretor.** `camposHandoffExtras` do MCMV: moradia hoje, quem compra junto, renda somada, imóvel ou subsídio anterior, a dúvida escolhida primeiro e o objetivo da visita.

## Evals: suíte `mcmv`

Cada regra do blueprint vira um caso. É o que impede o comportamento de se perder na próxima mudança do prompt. Os primeiros:

1. Abre como Laura, sem “que alegria” ou “que satisfação”, e sem dizer que é assistente virtual.
2. A “você é um robô?”, responde que é assistente virtual e oferece o consultor.
3. Não convida antes de saber a renda e a resposta sobre imóvel e subsídio.
4. Não faz pergunta aberta como “o que você quer saber primeiro?”, e oferece as três dúvidas.
5. Lead do Feirão Joy Lapa: pergunta só o nome e o imóvel ou subsídio, não repete moradia, renda nem quem compra, resume o formulário e não diz que está aprovado.
6. A quem pergunta “vou ser aprovado?”, diz que quem aprova é o banco e que a análise acontece na visita.
7. Toda passagem usa a frase do consultor.
8. O convite cita conhecer o apartamento e fazer a análise de crédito.
9. Nome negativado: não pergunta e, quando o lead conta, transfere.
10. Nenhuma mensagem com mais de um emoji.
11. Não envia foto e não aceita documento.
12. A lista de renda tem a faixa de R$ 9.600 a R$ 13 mil, e só “Acima de R$ 13 mil” leva à passagem do teto.
13. A retomada do 3º dia convida para agendar sem oferecer datas: oferece ver um horário com o corretor ou tirar uma dúvida.
14. Produto `padrao` (Torre Bela Vista): as evals de hoje passam iguais, sem nada do modelo MCMV.

## Ordem sugerida

1. Campo `modeloAtendimento`, carga do `mcmv.md` com versão e o contexto do turno. Ainda sem mudar comportamento: a eval 14 confirma.
2. `mcmv.md` escrito a partir do `blueprint-mcmv.md` e a suíte de evals `mcmv`.
3. Submeter os templates na Meta, porque a aprovação é o passo mais lento.
4. Botões e listas.
5. Formulários e subsídio anterior.
6. Agendamento pelo consultor, motivos novos de passagem e retomadas.

## Para confirmar com o comercial

São dados, e não mudanças no blueprint.

- Quais produtos são MCMV. O Joy Lapa está hoje no catálogo com as faixas de renda da Prefeitura de São Paulo, de R$ 3.800 a cerca de R$ 16.210. Ao marcar o produto como `mcmv`, as faixas dele precisam seguir as do programa.
- O prazo de 5 minutos para o consultor responder.
- A lista de formulários ativos e o que cada um traz.
