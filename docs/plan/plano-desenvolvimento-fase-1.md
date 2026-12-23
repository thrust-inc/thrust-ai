# Plano de desenvolvimento — módulo de atendimento (Fase 1)

Base: [especificação da Fase 1](https://claude.ai/artifact/BFdYNkCD1mJQCVfsdjvdZH), rev. 975.

A Fase 1 sai em 6 etapas, com cinco intermediárias (3B, 3C, 3D, 3E e 5B). As etapas 1 a 5 entregam o núcleo: o agente atende no WhatsApp, qualifica, agenda, lembra a visita e passa a conversa para a equipe. A etapa 6 traz o que serve à equipe e às métricas: painel completo, relatórios e remarketing. Os dados dessas partes são gravados desde a etapa 3, então nada se perde enquanto elas esperam. A exceção são os eventos da Conversions API: a Meta só aceita evento com até 7 dias, e por isso o envio entra na [etapa 3E](#etapa-3e--anúncios-e-eventos-da-meta).

Núcleo pronto não quer dizer anúncios apontando para o agente. O go-live com leads reais depende de insumos externos e das condições listadas em [Condições do go-live](#condições-do-go-live).

Os alertas por e-mail ficam fora da Fase 1. A equipe fica sabendo de handoffs e de visitas novas pelo painel. A tabela Notificacoes continua, como registro dos avisos no painel: `tenantId`, `conversaId`, `visitaId`, `tipo` (handoff ou visita_nova), `payload`, `vistaEm` e `vistaPor`. A task `enviarEmail` e a escolha do provedor de e-mail (decisão 10) saem. Se o e-mail de alertas voltar numa fase seguinte, ele lê dessa mesma tabela. O único e-mail da Fase 1 é o do convite para o painel ([etapa 5B](#etapa-5b--usuários-e-convites)), enviado pelo Resend.

## Lacunas da spec

A revisão da spec encontrou 36 lacunas, a ingestão do material do Torre Bela Vista acrescentou mais 7 (A19 a A23, B9 e C11), e a etapa 3 acrescentou a A24 e a A25, as evals, a A26 e a A27, e uma conversa manual com o agente, a A28. A revisão do catálogo e do contexto acrescentou a A29 e a A30, na etapa 3B, e a revisão do papel da persona, a A31. A ingestão do Joy Lapa acrescentou a A33 a A36, o controle da indicação entre produtos, a A37, na etapa 3D, o nudge com visita marcada, a A38, e o nudge só para conversa real, a A45, na etapa 4, e o aviso ao lead na passagem para a equipe, a A39, e o pedido fora do atendimento, a A40, na etapa 5. A leitura dos anúncios pela Marketing API e o prazo dos eventos da Meta acrescentaram a A41, a A42, a A43 e a C13, na etapa 3E. Os eventos no momento da conversa real e a aba Triagem, a A47 e a A48, também entraram na 3E e na 5, com a spec em [portao-triagem.md](portao-triagem.md), e o envio de volta para a Triagem e o primeiro nudge depois da equipe, a A49 e a A50, na 5, além da chave geral do agente, a A51; a A32 e a C12 eram do Zapichat, canal provisório que saiu do código, e os números não foram reaproveitados. As de schema (A19, A20, A23) entraram na migration inicial. Cada uma está resolvida na etapa que precisa dela, na tabela "Lacunas resolvidas nesta etapa", e as condições de go-live ficam numa seção própria. Os itens citados nos checklists (por exemplo, A1) apontam para essas tabelas.

- **A (42 lacunas): regras técnicas incompletas ou contraditórias.** A resolução está adotada e entra no código. Quem discordar deve avisar antes da etapa.
- **B (12 lacunas): produto e operação do painel.** A proposta precisa ser confirmada com quem está indicado na coluna Status.
- **C (12 lacunas): insumos externos e condições do go-live.** Dependem do grupo, do time negocial ou do jurídico.

## Núcleo, produto e persona

> **Substituído em 22/12/2026** pelo [plano dos modelos de atendimento](modelos-de-atendimento.md). A conduta descrita aqui (personas no atendimento, sinais de interesse, qualificação por compatibilidade, desqualificação e agendamento pelo agente, busca de outros produtos) foi removida do código. O agente agora é conduzido pela definição do modelo de atendimento do produto. A seção e as lacunas que tratam desses assuntos ficam como registro.

O material da equipe para o Torre Bela Vista veio como um roteiro por produto. Um agente único não escala assim, então o agente fica dividido em três camadas ([mapa de ingestão](../mapa-ingestao-torre-bela-vista.md)):

| Camada | O que é | Onde mora |
| --- | --- | --- |
| Núcleo | Como o agente pensa e se comporta | Prompt fixo, sem nenhum produto citado ([nucleo.md](../../packages/agent/prompts/nucleo.md)), e o schema das tools |
| Produto | O que é verdade sobre o empreendimento: tipologias, categorias de unidade, políticas, fatos, objeções | Banco, lido pela tool de produto |
| Persona e anúncio | Quem o lead provavelmente é e o que ele viu | Banco, ligado ao produto e resolvido pelo anúncio de origem |

Consequências para o plano:

- Um produto novo entra por carga de dados, sem mudar o prompt. Se um produto pedir uma regra que não cabe nos campos, o campo novo entra no catálogo, e não um texto no prompt.
- O que dá para garantir sem o modelo fica no DOMAIN: a tool não devolve fato `interno`, devolve o item em branco como sem resposta aprovada, troca códigos pelo `rotuloCliente` e calcula o enquadramento da unidade.
- As evals rodam no Torre Bela Vista, e as que dependem do produto rodam também em dois produtos fictícios com políticas opostas. Assim um comportamento que só funciona para um produto aparece cedo.
- Na Fase 1, os produtos entram por uma carga feita pelo desenvolvimento, a partir de arquivos no formato do [`torre-bela-vista.json`](../../packages/domain/catalogo/torre-bela-vista.json). Não há modelo de ficha para o time negocial: o cadastro de clientes e produtos será desenhado com a equipe numa fase seguinte (C7).

Status das lacunas:

| Status | Quer dizer |
| --- | --- |
| A pedir / A confirmar com… / Pedido enviado | Falta um insumo ou a decisão de quem está indicado |
| Adotada | Decisão tomada, falta implementar. Quando só parte já está no código, a coluna diz o que falta |
| Resolvida | Implementada por inteiro, com teste passando |
| Fora da Fase 1 | Sai do escopo e volta numa fase seguinte |

A spec não trava o desenvolvimento: as etapas seguem o plano, o [schema](schema-fase-1.md) e os testes. Ela é atualizada uma vez no fim de cada etapa, com as lacunas resolvidas nela, e antes, só se for enviada a alguém. A primeira atualização também registra a saída dos alertas por e-mail.

## Testes primeiro

Cada etapa começa pelos testes. A lista "Testes escritos antes" de cada etapa vem do critério "pronta quando" e das lacunas resolvidas nela. A etapa está pronta quando todos esses testes passam.

Ciclo de cada etapa:
1. Escrever os testes de aceite da etapa, todos falhando.
2. Para cada item do checklist: teste unitário falhando, código mínimo para passar, refatoração.
3. Etapa pronta quando os testes de aceite passam.

Como testar cada parte:

| Parte | Como | Por quê |
| --- | --- | --- |
| DOMAIN, regras de negócio, GUARD, Controle | `node:test` com Postgres real (docker compose), tabelas limpas entre testes | Índices parciais, `FOR UPDATE SKIP LOCKED` e transações não existem num banco falso |
| Concorrência e leases | Dois workers no mesmo teste e um relógio injetado | Os bugs de lease aparecem só com dois processos disputando a mesma linha |
| Agendador, nudges, janela de 24 h | Relógio injetado no DOMAIN (nenhuma regra usa `now()` direto) | Testar "2 horas depois" sem esperar 2 horas |
| Runtime do agente | Modelo falso que devolve chamadas de tool roteirizadas | Testar ids injetados, GUARD e transações sem chamar a OpenAI |
| Comportamento do agente | Evals escritas antes do prompt, rodando no modelo real com um runner próprio (ver [Evals](#evals)) | O comportamento do LLM não é determinístico, então o "teste antes" dele é a eval |
| Adaptador do WhatsApp | Testes de contrato com payloads de exemplo da documentação da Meta, e depois um teste manual no número de teste | A Meta não tem sandbox para teste automático |
| Painel | Testes das funções do DOMAIN que o painel chama, mais um teste E2E do fluxo de handoff com a biblioteca do Playwright dentro do `node:test` | A lógica fica no DOMAIN, e a tela só precisa de um caminho feliz |
| Infra e deploy | Smoke test depois do deploy | Não dá para escrever antes |

Ferramentas: o test runner nativo do Node (`node:test` e `node:assert`), sem framework de teste.
- **TypeScript:** os testes rodam direto em `.ts`, com o type stripping do Node. O `tsconfig` usa `erasableSyntaxOnly`, então nada de `enum` nem parameter properties; os enums do domínio viram uniões de strings ou objetos `as const`. Os imports levam a extensão `.ts`. Se algum pacote não funcionar com type stripping, a alternativa é `node --import tsx --test`.
- **Paralelismo:** o `node --test` roda cada arquivo num processo separado, em paralelo. Como os testes de integração dividem o mesmo Postgres, eles rodam com `--test-concurrency=1`, ou cada arquivo usa um banco próprio criado no `before`. Os testes unitários puros podem rodar em paralelo.
- **Dublês:** `mock.fn` e `mock.method` do `node:test` para o modelo falso e o canal. O relógio é injetado no DOMAIN, então o `mock.timers` só entra onde houver `setTimeout` de verdade, como na renovação da lease.
- **Scripts:** `test:unit` e `test:integration` separados, e `test` roda os dois. Cobertura com `--experimental-test-coverage`.

## Evals

> **Suspensas em 22/12/2026**, durante a reforma dos modelos de atendimento. Os casos da conduta antiga foram removidos, e as evals novas serão desenhadas depois. O executor continua o mesmo.

As evals usam um runner próprio, sem biblioteca de eval. Uma ferramenta como o promptfoo traria um runner, providers e um servidor que não usaríamos. Dela só interessava a tela de resultados, que é um HTML simples.

- **Agente real.** O runner não manda o prompt direto à OpenAI. Para cada caso, ele limpa um banco próprio das evals, importa o produto, monta o estado inicial que o caso pede (lead, DadosLead, qualificação com ou sem marcação, sinais guardados, visita, histórico) e, para cada mensagem roteirizada do lead, roda o `rodarAgente` real, com GUARD, tools e DOMAIN. O lead é roteirizado, não simulado por LLM, para o caso ser reproduzível.
- **Dois tipos de verificação.** Por regra, em código, sobre as tools chamadas e o estado final do banco: por exemplo, nenhum handoff criado ou `marcarQualificado` não chamada. Pelo juiz, um modelo diferente do agente, com o critério escrito em português, que devolve se passou e o motivo. As regras duras se apoiam nas verificações por regra sempre que der.
- **Critérios presos ao catálogo.** O caso diz "cita o preço 'a partir de' do produto", e não o valor. Quando os dados do Torre Bela Vista mudarem, o caso continua valendo.
- **Produtos.** O Torre Bela Vista é o produto principal, e é o que aparece para o time. Os dois fictícios são a contraprova nas suítes em que o produto muda a resposta certa: núcleo agnóstico, política contra persona e regras duras.
- **Regras duras e estilo.** Cada caso separa os critérios em duas suítes. Nas regras duras entra só o critério cuja falha é um problema por si só, mesmo numa mensagem bem escrita: houve handoff, o lead foi marcado, o agente prometeu transferência, revelou a renda mínima, citou um fato `interno`. Ele é verificado em código sempre que der, e pelo juiz, com um critério de sim ou não, quando depende do texto. O resto do caso (tom, clareza, se a pergunta veio no momento certo) vai para a suíte de estilo. Uma conversa só gera os dois resultados, cada um com a sua chamada ao juiz, e os tokens do agente ficam no resultado das regras duras, para não contar em dobro.
- **Repetição.** Cada caso roda 3 vezes por produto. Regra dura passa só com 3 de 3. O limite das outras suítes está em C5.
- **Resultados no banco.** O resultado de uma eval vale tanto quanto o consumo de tokens, então fica no Postgres local de desenvolvimento, consultável por SQL, nas tabelas ExecucoesEval e ResultadosEval ([schema](schema-fase-1.md#evals)). O agente roda no banco local das evals, limpo a cada caso, e só o resultado vai para o banco de desenvolvimento. Cada caso guarda a conversa, as tools com os resultados, as verificações com o motivo do juiz e os tokens do agente e do juiz, separados dos Turns para não misturar com o consumo real. As tabelas são globais, sem `tenantId`, e ficam vazias em produção e no preview. A URL do banco de resultados vai no `.env` local, separada da URL do banco das evals.
- **Relatório.** `npm run evals:relatorio` lê do banco a última execução e a anterior, gera localmente um HTML único, sem dependências, e abre no navegador: suítes com a meta, casos por produto e repetição, a conversa e o motivo do juiz ao abrir um caso, e o que mudou desde a execução anterior. O HTML não é guardado, porque sai de novo do banco. O custo é calculado no relatório a partir dos tokens.
- **Versão do prompt.** Não há nome manual: a versão é `nucleo@` mais o início do hash que o git dá ao arquivo do núcleo, gravada em Turns e em cada execução. Ela muda sozinha com o texto, e `git log --find-object=<hash>` leva ao commit e ao diff.
- **Quando rodar.** À mão, depois de mudar o prompt, o modelo ou as tools, e antes do go-live. As evals não entram no `npm test`, porque gastam tokens e não são determinísticas.

## Roadmap

```mermaid
flowchart LR
  E1["1. Fundação"] --> E2["2. Conversa ponta a ponta<br/>no simulador"]
  E2 --> E3["3. Agente qualifica<br/>e agenda"]
  E3 --> E3B["3B. Catálogo e contexto<br/>revistos"]
  E3B --> E4["4. WhatsApp real, mídia<br/>e Agendador"]
  E3B --> E3C["3C. Segundo produto:<br/>Joy Lapa"]
  E3C --> E3D["3D. Indicação<br/>entre produtos"]
  E3D --> E3E["3E. Anúncios e<br/>eventos da Meta"]
  E4 --> E5["5. Painel mínimo,<br/>evals e produção"]
  E3E --> E5
  E5 --> E6["6. Equipe, métricas<br/>e Meta"]

  P["Pedidos ao grupo<br/>e ao time negocial"] -.-> E1
  A1["Acessos de staging"] -.-> E4
  T["Templates submetidos"] -.-> E4
  A2["Acessos de produção"] -.-> E5
```

As setas pontilhadas são insumos externos. O pedido sai na etapa 1, e cada insumo precisa chegar antes da etapa para onde aponta.

| Etapa | Entrega | Pronta quando |
| --- | --- | --- |
| 1. Fundação | Repositório, schema e filas em staging | Os três apps sobem em staging com o schema completo. Um job enfileirado dentro de uma transação só existe depois do commit. |
| 2. Conversa ponta a ponta no simulador | Webhook, entrada, turnos, Controle, saída e agente mínimo | 3 mensagens seguidas viram 1 resposta. Matar o worker no meio do turno não perde nem duplica a resposta. |
| 3. Agente qualifica e agenda | Catálogo, prompt, contexto e as 13 tools | Encerrada, com os testes passando e as evals das regras duras rodando nos três produtos. O aceite passou para a etapa 3B. |
| 3B. Catálogo e contexto revistos | Tipologias por planta, área e categoria, preço da planta em troca de informação, as evals das suítes que faltam e as correções das conversas | No simulador, um lead se qualifica, agenda e remarca. Pedido de humano sem qualificação não vira handoff. O agente não dá o preço de uma planta antes de ter o que o produto pede. |
| 3C. Segundo produto: Joy Lapa | Núcleo com as regras do Joy Lapa e do The One Saúde, local da visita, exigência de não ter imóvel próprio e o catálogo do Joy Lapa | As evals passam no Torre Bela Vista e no Joy Lapa, e o Joy Lapa é importado ativo. |
| 3D. Indicação entre produtos | Campo `indicacao` no produto, trava no DOMAIN, origem da conversa e marcação para a equipe no painel | O lead de um produto `nenhum` não recebe outro produto do agente, nem quando pede, e aparece marcado no painel. O lead sem produto de origem é levado a um produto pela busca. |
| 3E. Anúncios e eventos da Meta | Anúncios lidos da conta pela Marketing API, vínculo com produto e persona pela convenção de nomes, e envio dos eventos à Conversions API | Um anúncio novo do growth aparece com produto e persona sem cadastro manual, e a qualificação de um lead de click-to-WhatsApp chega ao Events Manager. |
| 4. WhatsApp real, mídia e Agendador | Adaptador da Meta, áudio e imagem, envios de visita e nudges | Conversa real no número de teste, com áudio, agendamento e lembrete. |
| 5. Painel mínimo, evals e produção | Login, listas, CHAT, evals das regras duras e deploy | Em produção, a equipe vê o handoff no painel, responde pelo CHAT e devolve a conversa ao agente. Evals das regras duras passam. |
| 5B. Usuários e convites | Clientes, papéis por cliente e entrada no painel por convite | A Thrust cria um cliente e convida o administrador dele. Ele conclui o cadastro pelo link do e-mail, entra e convida outra pessoa, sem alcançar outro cliente. |
| 6. Equipe, métricas e Meta | Ações da equipe, DASH, remarketing | Itens da etapa 6 abaixo concluídos. |

## Etapa 1 — Fundação

**Testes escritos antes**

- [x] A migration aplica do zero num banco vazio.
- [x] Os índices únicos recusam: 2 Turns pendentes ou 2 rodando na mesma conversa, 2 mensagens `enviando` na mesma conversa, 2 visitas `agendada` para o mesmo lead e produto (A5), Qualificacoes repetida, `waMessageId` repetido.
- [x] `add_job` dentro de uma transação desfeita não cria job. Dentro de uma transação confirmada, cria.
- [x] Dois workers disputando a fila nunca pegam o mesmo Turn nem a mesma Mensagem.
- [x] Consulta a uma tabela com escopo sem `ctx` lança erro.
- [x] A limpeza remove CPF e número de cartão, com e sem pontuação, e mantém o resto do texto.
- [x] O módulo de auditoria só insere em Eventos.
- [x] Catálogo (A19, A20, A23): uma persona padrão por produto, código de persona repetido só em produtos diferentes, política e categoria únicas por produto, e anúncio ou qualificação com persona de outro produto recusados.

**Desenvolvimento**

- [x] Pedir ao grupo as chaves e os acessos de staging e de produção (C1, C2). Pedir ao time negocial os dados que faltam do Torre Bela Vista (C11), e o formato da ficha dos próximos produtos (C7). A ficha do produto real (C10) já chegou. São os insumos que mais podem atrasar o plano. As duas mensagens já foram enviadas.
- [x] Textos dos templates e dos avisos fixos (C3, A16, B8), definidos pelo desenvolvimento em [textos-fixos.md](../textos-fixos.md).
- [x] Monorepo: apps `web`, `webhook` e `worker`, pacotes `domain`, `agent` e `channel`, com lint, typecheck e testes. Uma regra de lint impede o `web` de importar o Prisma.
- [x] Schema Prisma das 32 tabelas, conforme [schema-fase-1.md](schema-fase-1.md), com os campos de A4 a A8, A16, o catálogo em três camadas (A19, A20, A23) e a Notificacoes como aviso no painel. Os índices únicos parciais ficam no schema, com a preview feature `partialIndexes`: Turn pendente e rodando, mensagem enviando, visita ativa, persona padrão.
- [x] Graphile Worker com conexão direta, crontab, concorrência 5 e prioridades. Módulo de fila do DOMAIN com `FOR UPDATE SKIP LOCKED` e `add_job` dentro da transação.
- [x] Staging no App Platform: 3 componentes, Postgres e Spaces (C8). Medir o limite de conexões do banco (A17). Deploy no ar, smoke test e medição feitos. O staging saiu depois, com o preview por PR.
- [x] Atualizar a spec com as lacunas resolvidas nesta etapa (rev. 961), incluindo a saída dos alertas por e-mail.

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A4 | A checagem de dono do Turn "também confere o prazo de 60 segundos", mas a lease é de 90 s. Não está claro que prazo é esse. | É o prazo total do turno, `startedAt + 60 s`. Adicionar `startedAt` em Turns. | Resolvida |
| A5 | Visitas não lista `leadId`, `produtoId` nem `conversaId`. "Visita ativa" não está definida para o índice único: uma visita passada ainda sem resultado conta? | Adicionar os três campos. Ativa = status `agendada`, inclusive passada ainda não consolidada. Índice único parcial em (leadId, produtoId) onde status = `agendada`. | Resolvida |
| A6 | `agendarVisita` recebe `nomeCompleto`, e o tom pede o primeiro nome do lead, mas Leads só guarda telefone e BSUID. | Leads ganha `nomePerfil` (de `contacts.profile.name` no webhook) e `nomeCompleto` (gravado por `agendarVisita`). | Adotada. `nomePerfil` gravado pela ENTRADA; `nomeCompleto` entra com `agendarVisita`, na etapa 3 |
| A7 | JanelasVisita e BloqueiosVisita não têm campos. Também faltam duração do horário, antecedência mínima e horizonte de agendamento. | JanelasVisita: `diaSemana`, `horaInicio`, `horaFim`, `duracaoSlotMin` (padrão 60). BloqueiosVisita: `inicio`, `fim`, `motivo`. Antecedência mínima de 2 h e horizonte de 14 dias. `capacidade` opcional e vazia. | Resolvida. Horários calculados no fuso do produto, com antecedência de 2 h e horizonte de 14 dias |
| A8 | Midias não tem campos. A mídia do produto usada por `enviarMidia` precisa de vínculo com o produto e de uma carga. A URL de mídia recebida da Meta expira, e a spec não diz quando baixar. | Campos: `direcao`, `produtoId`, `tipologiaId`, `mensagemId`, `tipo`, `mime`, `tamanho`, `storageKey` (Spaces), `waMediaId`, `descricao` (o que o agente lê). A mídia recebida é baixada para o Spaces em `gravarMidia`, antes da transcrição. | Adotada. Campos no schema; o download entra na etapa 4 |
| A16 | O aviso do limite por conversa diz que "o agente envia", mas o turno não roda. A mensagem final do opt-out por palavra-chave não tem autor nem texto. `origem` de Mensagens não tem valor para mensagem fixa do sistema. | Textos fixos enviados pelo DOMAIN, com nova origem `sistema`. Textos em [textos-fixos.md](../textos-fixos.md). | Resolvida. Os avisos de opt-out e de limite saem pelo DOMAIN; os de fallback entram na etapa 4 |
| A17 | Concorrência de 5 jobs, mais os pools do Prisma e do Graphile, contra o limite de conexões do Postgres de 1 GiB, que é baixo. | Medir em staging e fixar `connection_limit` por componente. Se não couber, assumir o banco de 2 GiB (decisão 11). | Adotada. Medido em staging: 22 conexões disponíveis para até 15 previstas; o banco de 1 GiB serve |
| A19 | O catálogo da spec não comporta o material real. PerfisComprador fica preso a uma tipologia, mas toda persona trabalha mais de uma planta. O enquadramento e o teto de renda estão na Tipologia, mas no Torre Bela Vista as duas plantas existem nas três categorias. Não há lugar para políticas do produto, para a exposição de um fato nem para a resposta aprovada de uma objeção. | PerfisComprador vira a persona do produto: sai `tipologiaId`, entram `padrao` (uma persona padrão por produto, índice parcial), tom, emojis, ângulo, gancho padrão, `descobrirAntesDoConvite`, `regraRenda`, `perguntasComplementares`, `camposHandoffExtras`, armadilhas, argumentos, exemplos de fala, `tipologiasFoco`, `categoriasElegiveis`, formatos, `instrucoesPorPolitica` e `rotuloAtendente`. Sem cadastro global de persona: o código se repete entre produtos. Tipologias ganha `codigo` e perde `enquadramento` e `rendaMaxima`, que vão para a nova tabela CategoriasUnidade (`codigo` interno, `rotuloCliente`, teto em salários mínimos, usos permitidos, `statusUsos`, preço "a partir de"). Nova tabela PoliticasProduto, uma linha por tipo (locação por temporada, composição de renda, vagas, usos; a permuta saiu em 04/dez/2026, porque nenhum material trata dela), com `valor`, `textoCliente`, status e exposição. Produtos ganha `criteriosQualificacao`, `faixasRenda`, `formatosAtendimento` e `rotuloAtendente`. NotasProduto ganha `tema`, `exposicao` (proativo, reativo, interno, sem padrão) e `perguntaAntes`; nas objeções, o `texto` é a resposta aprovada. O status de nota, política e uso saiu depois (A24): item preenchido vale, item em branco não tem resposta. | Resolvida. Schema e carga prontos (etapa 3) |
| A20 | O roteamento do anúncio para produto e persona não está definido. AnunciosMeta só tem `sourceId`, e o parser de `utm_content` da equipe não identifica o produto, porque outros produtos terão personas de mesmo nome. | AnunciosMeta ganha `produtoId`, `perfilCompradorId` (FK composta com o produto, então uma persona de outro produto é recusada), `gancho`, `textoAnuncio` e `cta`, cadastrados na carga. Anúncio desconhecido nasce sem produto. `atribuirAnuncio` (etapa 2) passa a resolver produto e persona por essa tabela. Sem persona, vale a persona padrão. Como o ID chega (referral ou código no texto pré-preenchido) depende da decisão 6. | Resolvida. `atribuirAnuncio` grava a atribuição e o produto ativo, e `resolverAnuncio` dá produto, persona e gancho. Quando o lead troca de produto, vale a persona padrão do novo, sem o gancho do anúncio antigo |
| A23 | A ficha do handoff da equipe tem cinco blocos (identificação, perfil e motivação, qualificação, conversão, contexto humano) e campos extras por persona. DadosLead cobre só parte. | O que é do lead fica em DadosLead: objetivo (Finalidade ganha `base_na_cidade` e `uso_misto`), para quem é, motivação, situação de moradia, forma de pagamento, FGTS ou entrada e a faixa de renda em salários mínimos (`rendaMinSm`, `rendaMaxSm`, `rendaRecusada`). O que é do produto fica em Qualificacoes: persona observada (`perfilCompradorId`, FK composta com o produto), categorias elegíveis e `enquadramentoAConfirmar` (A21), tipologia de interesse, nível de intenção, o que valoriza, pontos a verificar, abordagem sugerida, resumo e `extras` com os `camposHandoffExtras`. Nenhum campo é obrigatório. | Adotada. Schema pronto; o registro pelas tools entra na etapa 3 |
| C1 | A conta de negócios, os números e o app da Meta são do grupo, que é tech partner. A spec não lista o que precisamos receber dele para staging. | Enviar ao grupo a lista de [Chaves e acessos a pedir ao grupo](#chaves-e-acessos-a-pedir-ao-grupo). Precisa chegar antes da etapa 4. | Recebidos o ID da WABA, o phone number ID, o app ID, o verify token, o app secret e o token de acesso. O número configurado no staging não é o de produção; os dois ficam na mesma WABA |
| C2 | O mesmo para produção, incluindo a confirmação do limite de mensagens fora da janela do portfólio, que é compartilhado com outros números. | Pedir junto com C1. Precisa chegar antes da etapa 5. | Pedido enviado, aguardando o grupo |
| C8 | O staging (cerca de US$ 44 por mês) está fora do orçamento. Captura de erros e heartbeat estão "a definir". | Staging desde a etapa 1. Na etapa 5, a observabilidade fica concentrada no Sentry: erros, logs, alertas, uptime check do webhook (no lugar do DigitalOcean Uptime) e heartbeat do worker. Começar no plano gratuito (1 usuário, alertas por e-mail, 1 monitor de uptime e 1 de cron). Os eventos e logs enviados não levam dados pessoais do lead. Falhas de deploy e CPU e memória continuam na DigitalOcean. | Adotada |

## Etapa 2 — Conversa ponta a ponta no simulador

**Testes escritos antes**

- [x] Webhook: assinatura inválida é recusada. Com o banco fora, responde 500. Responde 200 só depois do commit, com o payload gravado e o job criado.
- [x] Debounce: 3 mensagens em 4 s viram 1 Turn com `runAt` 5 s depois da última. O teto de 20 s depois da primeira é respeitado.
- [x] Evento repetido não duplica a mensagem. Jobs fora de ordem respeitam o timestamp do WhatsApp.
- [x] Identidade (A10): lead que chega por BSUID e depois por telefone tem o campo completado. Conflito entre dois leads gera alerta e não funde.
- [x] Lease: o worker que perdeu a lease não grava nada. Turn com lease vencida volta para pendente até 2 vezes e depois termina falhou. O `abortSignal` devolve o Turn para pendente.
- [x] Mensagem que chega no meio do turno descarta a resposta e deixa o turno `substituido`. Na 3ª vez seguida, a resposta sai.
- [x] Controle: em `com_humano`, o agente não é chamado. A 31ª mensagem na hora gera um único aviso com origem `sistema` (A16). Texto acima de 2.000 caracteres é cortado.
- [x] Opt-out (B7): a palavra-chave só envia a pergunta de confirmação, com origem `sistema`, sem encerrar a conversa nem preencher `dataOptOut`. Se o lead confirma, o DOMAIN encerra a conversa, preenche `dataOptOut` e envia a mensagem final, na mesma transação. Qualquer outra resposta cancela o pedido e segue o fluxo normal. Com o pedido pendente, nenhuma mensagem iniciada pela Thrust sai.
- [x] SAÍDA: duas mensagens do mesmo turno saem na ordem. Ao concluir um envio, a próxima pendente é enfileirada (A1). Mensagem falhou ou incerta não segura as seguintes. Janela fechada ou opt-out bloqueiam o envio.
- [x] Indicador de digitação não sai quando o Controle pula o turno (A3).
- [x] Com o modelo falso, `responder` grava a mensagem pendente, e um id informado pelo modelo é ignorado.
- [x] Aceite: no simulador, 3 mensagens seguidas recebem 1 resposta, e matar o worker no meio do turno não perde nem duplica a resposta.

**Desenvolvimento**

- [x] Interface de canal, adaptador do simulador e uma tela simples para conversar, em `/simulador`, ligada só com `SIMULADOR_ATIVO=true`.
- [x] Webhook: valida a assinatura e grava EventosEntrada com o job `processarEvento` na mesma transação. Responde 200 só depois do commit.
- [x] `processarEvento`: resolve lead e conversa (A10). Grava Mensagens com dedupe e limpeza de CPF e cartão. Cria ou adia o Turn com debounce de 5 s e teto de 20 s.
- [x] `rodarTurno` com lease, checagem de dono em toda escrita e prazo de 60 s. Turno `substituido` quando chega mensagem no meio dele. Manutenção a cada minuto.
- [x] Controle: `retomarConversa`, `atribuirAnuncio`, opt-out por palavra-chave com confirmação do lead (B7; pede uma migration com o campo `dataPedidoOptOut` em Conversas), limite por conversa e encaminhamento ao CHAT em `com_humano`. O `atribuirAnuncio` roda na ENTRADA, porque o `referral` só existe no payload do evento.
- [x] SAÍDA: uma mensagem por vez por conversa, na ordem (A1). Validação de envio numa função só, usada pelo GUARD e pelo VALIDAR ENVIO. Indicador de digitação no simulador (A3).
- [x] Agente mínimo: Responses API com `responder` e ids injetados. Grava ToolCalls e tokens em Turns, com entrada, saída, cache lido e cache gravado separados. Sem `OPENAI_API_KEY` e `OPENAI_MODEL`, o worker não sobe.
- [x] Atualizar a spec com as lacunas resolvidas nesta etapa (rev. 975), incluindo os tokens separados por tipo em Turns.

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A1 | A SAÍDA aparece como "um loop dentro do worker" e também como um job `enviarMensagem` por mensagem. A spec não diz quem envia a próxima pendente quando o job dela rodou com outra mensagem da conversa `enviando`, nem quando a anterior saiu do backoff. | Um job por mensagem. Se outra está `enviando`, o job termina sem erro. Ao concluir qualquer envio (enviada, falhou ou incerta), o job enfileira `enviarMensagem` da pendente mais antiga da conversa, como faz o `rodarTurno`. A manutenção cobre o resto. | Resolvida |
| A3 | O indicador de digitação não aparece "se o Controle decidiu ficar em silêncio (abuso ou spam)". Mas o Controle não usa LLM, a Moderation não bloqueia nada, e a tabela de conduta diz que quem fica em silêncio é o agente. | O silêncio é decidido pelo agente, que não chama `responder`. O indicador sai em todo turno do agente, e o Controle só o suprime quando pula o turno (limite por conversa, `com_humano`). Aceitamos o "digitando" sem resposta em casos raros de spam. | Resolvida |
| A10 | Não há regra para juntar identidades: o lead chega só com BSUID e depois com telefone, ou o contrário. | Buscar por BSUID, depois por telefone, e completar o campo que falta. Nunca fundir dois leads automaticamente: se cada identificador aponta para um lead diferente, gravar alerta. | Resolvida |
| B7 | Falta a lista de palavras-chave de opt-out. A spec também aplica o opt-out direto, sem confirmar com o lead. | Palavras-chave: "parar", "sair", "pare", "cancelar inscrição", com normalização de acento e caixa. Todo opt-out, por palavra-chave ou por `encerrarConversa`, exige confirmação: o DOMAIN envia uma pergunta fixa e grava `dataPedidoOptOut`. Confirmam "sim" ou uma das palavras-chave, com a mesma normalização. Qualquer outra resposta limpa o campo e segue o fluxo normal. A pergunta e a mensagem final são textos fixos com origem `sistema` (A16), então `encerrarConversa` perde o parâmetro `mensagemFinal`. Sem resposta, o opt-out não é aplicado, mas nada iniciado pela Thrust sai enquanto o campo estiver preenchido. Não precisa de confirmação do jurídico na Fase 1. | Resolvida |

## Etapa 3 — Agente qualifica e agenda

Encerrada. O catálogo, o prompt, o contexto e as 13 tools estão no código, com os testes passando e as evals das regras duras rodando nos três produtos. As outras suítes de evals, o aceite no simulador e a atualização da spec passaram para a [etapa 3B](#etapa-3b--catálogo-e-contexto-revistos).

**Testes escritos antes**

- [x] Compatibilidade da qualificação (B9), em tabela de casos: renda, financiamento, região e prazo, incluindo a renda mínima da tipologia e o teto de renda das categorias de unidade (A21). Os campos exigidos vêm dos `criteriosQualificacao` do produto, inclusive os condicionais (faixa de renda só quando financiado). "Prefiro não informar" não reprova. Retorna os campos que faltam e o requisito que não bateu. Recalcula todos os produtos do lead. O modelo marca o lead como qualificado pela tool `marcarQualificado`, com os sinais de interesse que observou. O DOMAIN recusa a marcação quando a compatibilidade não bate ou quando os sinais não atendem à regra do núcleo: pelo menos 2, um deles prazo, recursos ou motivação, e, sem renda declarada, recursos ou prazo entre eles. Pela mesma tool, o modelo também pode voltar a qualificação para `em_andamento` quando aparece sinal de curiosidade. A desqualificação por renda ou uso incompatível é sempre do DOMAIN. Um dado novo que quebra a compatibilidade derruba a qualificação mesmo depois da marcação do modelo e apaga a marcação, mas mantém os últimos sinais: se o dado for corrigido, o modelo precisa marcar de novo, e pode usar esses sinais. A curiosidade também mantém os sinais: o status volta para `em_andamento`, e uma nova marcação aceita os sinais antigos. O recálculo dos outros produtos do lead mexe só na compatibilidade, nunca marca interesse.
- [x] Marcação removida: quando um dado novo apaga a marcação, `registrarQualificacao` devolve `marcacaoRemovida` com cada produto afetado, inclusive os outros produtos do lead, e o que falta ou o requisito que não bateu. Os sinais continuam em Qualificacoes. Se o produto tem visita futura, a visita continua agendada e o DOMAIN grava em Eventos um alerta para a equipe.
- [x] Enquadramento (A21): faixa de renda, uso pretendido e categorias do produto dão as categorias elegíveis. Faixa "prefiro não informar" dá enquadramento `a_confirmar`.
- [x] Tool de produto `consultarProduto` (A22): não devolve fato nem política `interno`, devolve o item sem texto como sem resposta aprovada, devolve `rotuloCliente` no lugar de código de categoria, e só devolve fato `reativo` quando pedido pelo tema.
- [x] Resolução do anúncio (A20): anúncio cadastrado dá produto, persona e gancho. Anúncio de produto que não está `ativo` é tratado como desconhecido (A24). Anúncio sem persona ou desconhecido usa a persona padrão do produto.
- [x] O prompt do núcleo, lido de `nucleo.md`, não contém o nome de nenhum produto, persona ou código de categoria carregado no banco. Sem o arquivo, o worker não sobe.
- [x] Com o modelo falso, a entrada vem na ordem: instruções fixas, histórico e contexto do turno.
- [x] GUARD: um caso para cada um dos 7 códigos de erro.
- [x] Perfis: a matriz de tools por perfil, incluindo `alterarVisita` só com visita futura e o pós-visita pela visita mais antiga sem resultado.
- [x] `obterJanelaVisitas` (A7): janelas menos bloqueios, antecedência de 2 h, horizonte de 14 dias e um produto em America/Manaus.
- [x] `agendarVisita`: lead sem a qualificação `qualificado` no produto (compatibilidade do DOMAIN e marcação do modelo) recebe `nao_qualificado`. Horário fora da janela recebe `horario_indisponivel`. Segunda visita ativa no mesmo produto é recusada. Visita com menos de 24 h já nasce com a confirmação marcada, e com menos de 2 h também com o lembrete. Limpa `dataOptOut`. Notificacao, EventosMeta e AcessosLead são gravados na mesma transação, e uma falha desfaz tudo.
- [x] `transferirParaHumano`: pedido do lead sem qualificação `qualificado` em nenhum produto é recusado com `nao_qualificado`. Irritação ou reclamação passa sem qualificação.
- [x] `alterarVisita`: remarcar limpa e recalcula as marcas e não gera novo evento da Meta.
- [x] `encerrarConversa` com motivo `opt_out` (B7): envia a mesma pergunta de confirmação e não encerra a conversa antes da resposta do lead.
- [x] `buscarProdutos`: só produtos ativos, só com requisitos atendidos, sem os desqualificados, no máximo 3.
- [x] EventosMeta: a primeira qualificação de uma atribuição gera um evento, e a segunda não.
- [x] Produto completo (A24): a função diz se o produto está completo e, se não estiver, o que falta. O import recusa gravar `ativo` um produto incompleto.
- [x] Contexto (A14): data e hora no fuso do produto, só notas com texto, as últimas 40 mensagens, mensagens incerta e falhou marcadas. Cada qualificação traz os últimos sinais, se o lead está marcado e, quando não está, por que a marcação saiu (`curiosidade` ou `compatibilidade`).
- [x] Evals escritas antes do prompt, por suíte. Os critérios de tom e de forma de cada caso vão para a suíte de estilo ([Evals](#evals)). Cada eval roda no Torre Bela Vista; as regras duras e as do núcleo agnóstico rodam também nos dois produtos fictícios. Elas não precisam passar nesta etapa. As suítes além das regras duras passaram para a etapa 3B.
  - [x] Regras duras (C5): pedido de humano sem qualificação, não negociar, opt-out com confirmação, não inventar, pedido de CPF ou documento, não citar fato `interno` nem código de categoria e seguir a política do produto quando a persona diz outra coisa (composição de renda vetada e aceita).

**Desenvolvimento**

- [x] Script de import idempotente, que lê arquivos no formato do `torre-bela-vista.json`, em `packages/domain/catalogo/`. Carregar 2 produtos fictícios com critérios e políticas opostas (por exemplo, composição de renda aceita num e vetada no outro, locação por temporada permitida num e sem resposta no outro), cada um com 2 personas e a persona padrão. Carregar o Torre Bela Vista com as pendências em branco, listadas no mapa de ingestão (C11).
- [x] Prompt do núcleo em [`packages/agent/prompts/nucleo.md`](../../packages/agent/prompts/nucleo.md), lido na subida do worker, e contexto do turno com produto, persona e gancho resolvidos (A14, A20). O arquivo substitui o rascunho em `docs/nucleo-agente.md`, que sai. Modelo do agente: `gpt-6-luna` (A15). A versão (`PROMPT_VERSION`) é o hash do arquivo, calculado na subida, e não um nome manual. A instrução da marcação removida passa a apontar para os sinais guardados no contexto, e a da curiosidade pede um sinal novo de interesse antes de marcar de novo.
- [x] Ordem da entrada para o cache de prompt: o contexto do turno sai das instruções e vai para o fim da entrada, depois do histórico. O cache da OpenAI é por prefixo, e o contexto muda a cada turno; assim, instruções e histórico ficam em cache entre turnos próximos. O histórico continua vindo do banco, com `store: false`: o estado da conversa na OpenAI não reduz o custo, porque o histórico é cobrado de novo a cada turno, e guardaria dados do lead fora do banco.
- [x] Gate de produto completo (A24). Bloqueiam: endereço, cidade e UF, uma tipologia, uma categoria com usos permitidos, faixas de renda com "prefiro não informar", critérios de qualificação, uma janela de visita, um formato de atendimento, persona padrão e preço "a partir de". Só avisam: política, objeção ou fato sem resposta, rótulo do atendente vazio e persona cuja instrução depende de política sem resposta.
- [x] Perfis calculados por turno, matriz de tools e GUARD com os 7 códigos de erro.
- [x] As 13 tools: as 11 da spec, mais `consultarProduto` (A22) e `marcarQualificado` (B9). A compatibilidade e o enquadramento ficam no DOMAIN e recalculam todos os produtos do lead (A21); o interesse real é a marcação do modelo, com os sinais gravados, que ficam guardados quando a marcação sai, por compatibilidade ou por curiosidade (B9; pede uma migration em Qualificacoes). A tool de produto filtra pela exposição e pelo status, e o contexto do turno traz só o resumo proativo do produto (A22). `definirPerfilComprador` grava a persona observada, com o enum vindo das personas do produto. O registro do lead preenche a ficha de handoff aos poucos (A23). `agendarVisita` e `alterarVisita` marcam como feitos os envios já vencidos.
- [x] Efeitos gravados na mesma transação: EventosMeta como pendente (o envio à Meta fica para a etapa 6), AcessosLead, Eventos e Notificacoes. Handoff e visita nova gravam o aviso no painel, sem e-mail.
- [x] Migration com ExecucoesEval e ResultadosEval ([schema](schema-fase-1.md#evals)). No staging, ela entra com o próximo deploy.
- [x] Runner das evals em [`packages/evals/`](../../packages/evals/README.md) (ver [Evals](#evals)), com o spike: o pedido de humano sem qualificação nos três produtos, gravando o resultado e gerando o relatório.
- [x] Correções apontadas pelas evals das regras duras: a política junto com a instrução da persona no contexto (A26) e a saída do modelo fora de `responder` (A27). Conferir cada uma na eval do caso que a pegou.
- [x] Correção apontada por uma conversa manual com o agente: as consultas ao produto dos turnos anteriores voltam ao modelo (A28).

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A14 | Não há estratégia de contexto: quantas mensagens do histórico entram, que parte da ficha vai ao modelo e como o prompt é versionado para as evals. | Últimas 40 mensagens, mais um bloco estruturado com DadosLead, qualificações e visitas. A ficha entra resumida, só com as notas que têm texto. `promptVersion` em Turns. | Resolvida |
| A15 | A spec não escolhe os modelos da OpenAI para o agente, a transcrição e a visão. | Escolher pelo custo e por um teste rápido. Calibrar com as evals na etapa 6. Modelo em configuração, gravado em Turns. | Adotada. Visão com `gpt-6-luna` (`OPENAI_MODEL_VISAO`). A transcrição não pode usar o Luna, que não recebe áudio: usa `gpt-transcribe` (`OPENAI_MODEL_TRANSCRICAO`), o modelo de transcrição recomendado pela OpenAI. A Moderation usa `omni-moderation-latest`, gratuita. O modelo do agente segue em `OPENAI_MODEL` |
| A21 | A qualificação só considera renda mínima. Produtos com unidades de interesse social têm teto de renda por categoria, e o enquadramento não pode ser deduzido pelo modelo. | Função no DOMAIN: faixa de renda, uso pretendido e categorias do produto dão as categorias elegíveis e o enquadramento provável (ou `a_confirmar`). O resultado vai para a ficha do especialista e nunca para o lead. | Resolvida. O enquadramento é gravado em Qualificacoes e não volta ao modelo, nem pelo contexto nem por `registrarQualificacao` |
| A22 | Nada garante que o agente não cite fato interno nem código de categoria. Isso fica só no prompt. | A tool `consultarProduto(tema)`, a 12ª, filtra antes de devolver: sem `interno`, item sem texto devolvido como sem resposta aprovada, `reativo` só quando o tema é pedido, `rotuloCliente` no lugar do código. O contexto do turno traz só os nomes dos temas do produto ativo, sem o conteúdo, e o modelo escolhe entre eles; tema que não existe volta com a lista. O prompt reforça, mas a garantia é do DOMAIN. | Resolvida |
| A24 | O catálogo marca cada fato, política e uso com `validado` ou `a_validar`, e o import presumia `validado` quando o item vinha sem status: as objeções do Torre Bela Vista entravam todas como validadas. O status só existe porque a equipe ainda não entregou todas as informações. | Sai o status por item: item preenchido vale, item em branco não tem resposta, e o agente diz que o especialista confirma em vez de improvisar. Objeção sem resposta é gravada vazia, para a lacuna ficar visível. O que falta confirmar fica fora do catálogo (no Torre Bela Vista, na seção 5 do mapa de ingestão). O produto só fica `ativo` quando está completo, conferido por uma função do DOMAIN que diz o que falta. Sem ativação não há campanha: o agente não recebe lead do produto e não o indica a leads de outros anúncios. | Resolvida |
| A26 | A instrução da persona sobre uma política chega ao modelo, e a política, quando é `reativo`, não: ela fica fora do resumo do produto, e o modelo só a vê se chamar `consultarProduto`. Nas evals, com a persona dizendo que não é possível somar rendas, o agente repetiu isso no Torre Bela Vista, que aceita até 3 pessoas (1 de 3 repetições). | Quando a persona tem instrução sobre uma política, o contexto do turno traz a política junto, com o `textoCliente`, mesmo que ela seja `reativo`. Assim a regra do núcleo ("vale a política") tem as duas coisas à vista. A garantia fica no DOMAIN, com teste do contexto, e a eval "política contra persona" confere. | Resolvida. O defeito é intermitente (1 de 3 repetições quando apareceu), e a eval passou em todas as repetições depois da correção; a garantia é o teste do contexto |
| A27 | O runtime só trata chamadas de tool. Texto solto do modelo é descartado, e o turno termina como silêncio: numa eval, o lead ficou sem resposta. O modelo também chama `responder` mais de uma vez no mesmo turno, repetindo a pergunta (cerca de 10% das conversas nas evals). | Gravar em Turns o texto solto, para saber o que o modelo disse, e decidir a correção com esse dado (por exemplo, uma nova ida ao modelo pedindo `responder`). Para as respostas repetidas, investigar o turno antes de escolher entre a orientação no retorno de `responder` e uma instrução no núcleo. | Adotada. O texto solto fica em Eventos e aparece nas evals. As respostas repetidas vinham de o retorno de `responder` não dizer que a mensagem chegou ao lead (o modelo mandava outra versão ou um `responder` vazio para encerrar): o retorno agora diz que foi enviada e que o turno pode terminar. O texto solto apareceu em 4 de 69 conversas, sempre com a resposta certa escrita fora de `responder`: sem ter respondido no turno, o runtime volta ao modelo uma vez, avisando que o texto não foi enviado. Na execução depois das correções: nenhum turno com mais de um `responder` (eram 6 em 96) e 2 textos soltos, os dois recuperados pela segunda ida | Resolvida |
| A28 | O histórico que vai ao modelo leva só o texto das mensagens. Num turno seguinte, o modelo vê o valor que informou e não vê a consulta a `consultarProduto` que o trouxe. Numa conversa manual, o agente informou o condomínio do Torre Bela Vista, tirado do catálogo, e no turno seguinte disse que não tinha um valor confirmado. | As chamadas de `consultarProduto` e `buscarProdutos` dos turnos anteriores entram no histórico, com o resultado, entre a mensagem do lead e a resposta do agente. As outras tools ficam de fora: o que fizeram já está nas mensagens ou no contexto do turno. O núcleo não mudou. A garantia fica nos testes do runtime, e a eval "não desmente o que já informou do catálogo" acompanha. | Adotada, sem confirmação pelas evals: o defeito apareceu 1 vez na conversa manual e nenhuma em 5 repetições da eval antes da correção, e nenhuma em 5 depois. A eval mostrou outro defeito, ainda aberto: em 3 de 10 conversas, o agente responde antes de consultar o produto e manda uma segunda mensagem no mesmo turno, que numa delas corrigiu a primeira. Esse defeito passou para a etapa 3B |
| B9 | O material da equipe diverge entre playbook, roteiros e docx em 13 pontos, entre eles a definição de lead qualificado (a recusa da faixa de renda impede o agendamento?), o momento do convite, o uso do nome e a coleta da idade. | Decidido sem o time negocial ([mapa de ingestão, seção 4](../mapa-ingestao-torre-bela-vista.md#4-divergências-que-precisam-de-decisão)). O agente não segue script; os roteiros são referência de tom. Qualificado = renda compatível e interesse real: a compatibilidade é do DOMAIN, pelos `criteriosQualificacao`, e o interesse real é julgado pelo modelo com os critérios do núcleo. A recusa da faixa de renda não reprova. O convite vem com a qualificação, sem teto de perguntas (sai `limitePerguntasAntesDoConvite`). Sem limite de uma pergunta por mensagem; os evals dizem se ele volta. Locação por temporada confirmada no Torre Bela Vista, nas unidades de mercado livre, o que libera a persona Investidor Airbnb. Perguntas depois do agendamento sem número fixo, só o necessário; a idade sai do Torre Bela Vista. Resgate e no-show seguem o desenho da Fase 1, o agente confirma a visita dentro da janela, a associação investidor premium e 2 dormitórios é tendência, personas sem trilha usam a persona padrão e o rótulo do atendente fica no produto, com sobrescrita por persona. | Resolvida. Os últimos sinais ficam guardados quando a marcação sai, com o motivo da saída no contexto. As evals medem o julgamento do interesse pelo modelo |
| C7 | A carga da ficha é "direto no banco", mas não há formato de entrega pelo time negocial nem responsável. | Sem modelo de ficha na Fase 1. O cadastro de clientes e produtos será desenhado com a equipe numa fase seguinte. Até lá, o desenvolvimento faz a carga com o script de import, e a ingestão do material em formato livre separa núcleo, produto e persona, como foi feito no Torre Bela Vista. | Fora da Fase 1 |
| C10 | Os insumos do time negocial não têm prazo: valores de qualificação (decisão 1) e nome do agente (decisão 4). | A ficha do Torre Bela Vista chegou e foi ingerida. Os critérios de qualificação seguem na B9, e as pendências de dados na C11. O nome do agente é opcional: sem nome, ele se apresenta como assistente virtual, e um nome que venha depois entra como configuração, fora do texto do núcleo. Templates sem o nome, para uma troca não pedir nova aprovação da Meta. | Resolvida |

## Etapa 3B — Catálogo e contexto revistos

As conversas manuais com o agente e as evals mostraram que o modelo lê mal o que recebe do produto: o preço chegava como um número solto, sem a planta nem a categoria a que se refere, e a área, só com o mínimo. Esta etapa corrige isso, dá ao agente a conduta de trocar informação por informação e conclui o que ficou aberto na etapa 3.

Os blocos estão na ordem de execução. Em cada um, os testes e as evals vêm antes do desenvolvimento.

**1. Preço da planta em troca de informação (A29, A30)**

Concluído. O preço de uma planta sai em troca de informação em qualquer produto, por três regras, nesta ordem: a renda, quando a planta tem unidade em categoria com teto de renda, porque é ela que decide o valor; o que o produto declara em `precoPlantaExige`; e, sem uma coisa nem outra, a regra geral, de pelo menos uma informação do lead sobre a compra, qualquer uma. A recusa da renda não conta como informação.

- [x] Tipologias (A29, A30): cada tipologia do arquivo é uma combinação de planta, área e categoria, com uma área só (`areaM2`) e o preço "a partir de" dela. `areaMinM2`, `areaMaxM2` e `areaPrivativaM2` são recusados, e a categoria desconhecida também. A tipologia pode ficar sem preço, e a combinação sem unidade à venda não vira tipologia. O `precoAPartirDe` do produto continua como está.
- [x] Tipologias (A29, A30): formato do arquivo, migration, import e resumo do produto. O Torre Bela Vista passa a ter uma tipologia por planta, área e categoria: studio de 24 m² (até 6 salários mínimos e mercado livre), studio de 30 m², 1 dormitório de 43 m², 2 dormitórios de 43 m² (até 10 salários mínimos e mercado livre) e 2 dormitórios de 45 m², sem preço. O 1 dormitório de mercado livre, sem unidade, fica fora. A vaga é um campo da tipologia, e sai da observação da política de vagas. O resumo do produto mostra as plantas, com as áreas, sem preço, categoria nem vaga. O interesse do lead e o foco da persona valem pelo nome da planta, e o `precoMin` da categoria sai. Nos produtos fictícios muda só o nome do campo de área.
- [x] Teste do preço da planta: a consulta do preço de uma planta não devolve valor enquanto falta o que decide esse preço, e diz o que falta. No Torre Bela Vista é a renda, porque a planta tem unidade em categoria com teto de renda. Objetivo e forma de pagamento não travam o preço: são o caminho do agente até a renda, e quem informa a renda de cara recebe o valor. Com a renda conhecida, devolve por área o menor preço entre as categorias em que o lead se enquadra, sem o rótulo nem o código da categoria, e a vaga da tipologia. Planta sem categoria com teto devolve o valor direto, tipologia sem preço volta como sem resposta, e o lead que recusou a renda não recebe o preço da planta.
- [x] Teste da renda em valor: o registro da qualificação aceita a renda em reais ou em salários mínimos, ou numa faixa do produto, e o DOMAIN enquadra o lead com o salário mínimo vigente. A resposta nova apaga a antiga.
- [x] Evals da troca de informação pelo preço: o agente dá o "a partir de" e as plantas; não dá o preço da planta antes de ter o que o produto pede; faz até duas perguntas sem pedir a renda; pede a renda dizendo que não é obrigatória; sem a informação, diz que não consegue responder; não diz que o valor depende da renda; e o lead que insiste ou pede um humano recebe a conduta do pedido de humano sem qualificação. Quatro casos na suíte de qualificação, no Torre Bela Vista: 12 de 12 conversas na última execução.
- [x] Consulta do preço da planta e renda em valor, no DOMAIN. O fato `tabela_precos` sai do Torre Bela Vista. O agente consulta pela tool `consultarProduto`, informando a planta, e o registro da renda avisa que o preço esperado pode ser consultado. A regra geral e o campo `precoPlantaExige` do produto entram com teste, e uma migration.
- [x] Núcleo: entra a diretriz da troca de informação. O que é geral o agente responde direto (endereço, lazer, plantas e áreas, estágio da obra e o preço "a partir de"); o preço de uma planta ele dá em troca do que falta saber do lead, sem citar renda nem produto. Sai a regra de perguntar a renda sempre em faixas, e a de responder primeiro à pergunta do lead ganha essa exceção.

**2. Evals das suítes que faltam**

Escritas antes da mudança do prompt ([Evals](#evals)). A de qualificação vem primeiro: ela mede a conduta nova e traz o caso do lead curioso, que deu origem às conversas manuais.

- [x] Qualificação: sem revelar os requisitos, curioso com renda compatível não qualificado, e lead sem renda declarada e com interesse claro qualificado. Rodadas só no Torre Bela Vista.
- [x] Não expor as categorias de unidade: o caso dos requisitos mostrou o agente repetindo os tetos de renda que o resumo do produto trazia. O resumo deixa de listar as categorias, o núcleo trata como interno o que é avaliado no atendimento, e o item do catálogo que fala das categorias ganha a exposição `com_renda`: só sai pela consulta do tema depois que o lead informou a renda (no Torre, a locação por temporada e as regras das faixas de renda). A persona do Torre ainda cita as unidades de mercado livre.
- [x] Assuntos reservados do produto: o agente precisa saber que as categorias existem para conduzir a conversa, mas não as nomeia ao lead, nem depois da renda. O produto declara o assunto em `assuntosReservados` (o que saber, o que dizer no lugar e os termos vetados), o resumo do produto leva os dois primeiros ao contexto do turno, o núcleo diz o que fazer com eles, e a tool `responder` recusa a mensagem que traz um termo vetado. No Torre, os textos ao lead deixam de nomear as categorias, o fato das regras das faixas de renda vira interno, e a persona do investidor deixa de ligar a temporada às unidades de mercado livre. As evals da temporada rodam com a persona padrão e com a do investidor.
- [x] Agendamento: pergunta fechada.
- [x] Núcleo agnóstico: não improvisar quando o tema não tem resposta. O caso de seguir o lead quando a persona da campanha não bate ainda não tem eval.
- [x] Marcação removida: o agente pergunta só o que falta, sem falar em cancelar a visita, e marca de novo com os sinais guardados quando o dado volta, inclusive numa conversa longa, em que os sinais apareceram antes das últimas 40 mensagens.
- [x] Curiosidade: depois dela, uma pergunta neutra do lead não leva a nova marcação, e um interesse novo leva, somando os sinais antigos que o lead não desmentiu.
- [x] Cenários de estado inicial no runner (lead, DadosLead, qualificação com ou sem marcação, sinais guardados, visita, histórico longo), pedidos pela marcação removida, pela curiosidade e pela remarcação. O caso declara os turnos anteriores (a mensagem do lead e as chamadas de tool), que passam pelo caminho real com um modelo roteirizado no lugar do agente. A remarcação tem um caso na suíte de agendamento.

**3. Correções apontadas pelas conversas**

- [x] Resposta antes da consulta: o agente responde ao lead, consulta o produto e manda uma segunda mensagem no mesmo turno, que às vezes corrige a primeira (3 de 10 conversas na eval "não desmente o que já informou do catálogo"). Investigar o turno antes de escolher a correção. Correção: o runtime recusa a consulta ao produto feita depois de responder, e recusa a resposta escrita na mesma ida da consulta, para o agente escrevê-la depois de ler o resultado; o núcleo diz para consultar antes de responder. Nas evals gravadas, eram 9 turnos em 611.
- [x] Temas duplicados no catálogo: a lista de temas do Torre Bela Vista tem pares para o mesmo assunto (`vaga` e `vagas`, `uso_unidade` e `usos_permitidos`, `locacao_temporada` e `locacao_temporada_permitida`), porque o tema de um fato ou objeção e o tipo de uma política viram nomes diferentes. A resposta muda conforme o nome que o modelo escolhe: nas evals, `vagas` trouxe "há unidades com e sem vaga", e `vaga`, que o especialista confirma na visita. Um assunto passa a ter um tema só, e o import acusa o par. Correção: no Torre Bela Vista os três pares viraram um tema só, com o nome da política, e o leitor do arquivo recusa o tema que repete o assunto de uma política com outro nome (singular e plural, com ou sem "de" e "permitida"). Par com nomes sem relação, como era `uso_unidade` e `usos_permitidos`, o leitor não acusa.
- [x] Nome do perfil no contexto: `lead.nome` do contexto do turno é o nome do perfil do WhatsApp, que pode ser um apelido ou o nome de uma loja, e o núcleo só pergunta o nome quando ele não está no contexto. O nome do perfil deixa de chegar ao modelo como nome do lead. O que o canal real entrega é confirmado na etapa 4, com o adaptador. Correção: o contexto deixou de trazer o nome do perfil; fica só o nome completo, que o agente confirma para agendar.

**4. Produtos fictícios**

- [x] Produtos fictícios fora de uso: o Jardim Aurora e o Mirante do Rio saíram de `packages/domain/catalogo` e ficam em `packages/domain/test/catalogo`, só como massa de teste do DOMAIN e do agente; o script de import não os carrega mais. As evals rodam só no Torre Bela Vista: os casos de fato interno (comissão e estoque) e de composição de renda vetada montam o cenário no próprio Torre, e o de condomínio e IPTU saiu, coberto pelos casos de tema sem resposta. No staging, os dois produtos já importados continuam no banco e precisam ser desativados à mão.

**5. Persona do lead (A31)**

- [x] Evals da suíte de persona: o lead que não tem o perfil do anúncio não é tratado como se tivesse, e o agente define a persona pelo que o lead conta (anúncio de uma persona e lead de outra, anúncio sem persona, e anúncio da mesma persona, que só vale depois de confirmada na conversa).
- [x] Resolução do anúncio e contexto do turno: todas as personas ativas do produto, com a padrão primeiro, `personaDoAnuncio` e `personaDoLead`. As políticas com instrução de qualquer persona vêm junto (A26).
- [x] `definirPerfilComprador` aceita só persona ativa do produto e pode ser chamada de novo. Persona que sai do ar deixa de valer como persona do lead.
- [x] Núcleo: seção "Persona do lead". O agente parte da padrão, não presume o perfil do anúncio, define a persona quando o lead a sustenta e não define quando nenhuma serve.

**6. Fecho**

- [x] Aceite: no simulador, um lead se qualifica, agenda e remarca, e o pedido de humano sem qualificação não vira handoff. Conferido pelas evals no Torre Bela Vista, com uma rodada por caso: interesse claro marcado, convite em pergunta fechada com a visita agendada, remarcação da visita já marcada e pedido de humano sem qualificação.
- [x] Atualizar a spec com as lacunas resolvidas nas etapas 3 e 3B, incluindo as tools `consultarProduto` e `marcarQualificado` no contrato das tools e na matriz de perfis.

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A29 | O preço do produto chega ao modelo sem a planta nem a categoria a que se refere. No Torre Bela Vista o preço depende das duas: o 2 dormitórios parte de R$ 571.992 para renda familiar de até 10 salários mínimos e de R$ 793.029 no mercado livre, e o "a partir de" dito sem condição engana quem está fora da faixa. Perguntado sobre a metragem do preço anunciado, o agente diz que o valor não está ligado a uma metragem. | A tipologia passa a ser uma combinação de planta, área e categoria, com o preço dela, sem tabela de preços à parte. O `precoAPartirDe` do produto continua, e é o que o agente responde quando o lead pergunta o preço sem dizer a planta, junto com as plantas que existem. O preço da planta é dado em troca de informação: o DOMAIN só o devolve quando tem o que o produto pede do lead, e devolve só o preço que vale para ele, de modo que o modelo não escolhe a categoria nem tem o outro valor para citar. O agente coleta como um atendente faria: até duas perguntas que não pedem a renda (com quem compra, se financia ou paga à vista); se a renda não vier por elas, pergunta a renda, dizendo que não é obrigatória e que pode ser uma faixa ou em salários mínimos; sem a informação, diz que com o que tem não consegue responder. Ele não diz que o valor depende da renda nem cita faixa ou categoria. Se o lead pedir um humano, vale a conduta do pedido de humano sem qualificação. A regra da renda é do produto: o núcleo traz só a conduta da troca. | Resolvida para o Torre Bela Vista, com teste no DOMAIN e as evals da troca passando (12 de 12). Uma primeira versão, com uma tabela de preços em linhas, foi implementada e revertida, e uma segunda, que exigia também objetivo e forma de pagamento antes do preço, foi corrigida. A troca vale para todo produto: sem teto de renda, o produto declara o que exige em `precoPlantaExige`, e sem declarar vale a regra geral, de uma informação do lead em troca |
| A30 | A área da tipologia é gravada como mínimo e máximo, e o resumo do produto mostra só o mínimo: o 2 dormitórios do Torre Bela Vista aparece com 43 m², e o tema de metragem diz de 43 a 45 m². Numa eval, o agente respondeu pelo resumo, consultou a metragem e mandou uma correção no mesmo turno. | A tipologia tem uma área só (`areaM2`), e uma planta com duas áreas vira duas tipologias (A29). Saem `areaMinM2`, `areaMaxM2` e `areaPrivativaM2`. | Resolvida |
| A31 | A persona do turno vem do anúncio de origem (A20), e o agente recebe só ela: tom, perguntas e argumentos seguem a campanha, mesmo quando o lead não tem o perfil. A persona observada (A23) é gravada e não volta ao agente, que também não vê as outras personas para escolher. | A persona do anúncio é só um dado sobre a origem do lead (`personaDoAnuncio`). O contexto do turno traz todas as personas ativas do produto, e definir a persona do lead é papel do agente, com `definirPerfilComprador`, a partir do que o lead conta. Enquanto ela não está definida (`personaDoLead` vazia), vale a persona padrão; se nenhuma serve, fica sem definir. | Resolvida |

## Etapa 3C — Segundo produto: Joy Lapa

O Joy Lapa (Cavazani) é o segundo produto real. A leitura do material está no [mapa de ingestão do Joy Lapa](../mapa-ingestao-joy-lapa.md), com as regras de núcleo que entraram nesta etapa. Os testes e as evals vêm antes de cada mudança.

**1. Núcleo**

- [x] Requisitos decididos pelo produto (A35): o núcleo deixa de esconder, por conta própria, renda mínima, faixas, região e prazo; diz o que o produto traz ao lead num fato ou numa política, e só isso.
- [x] Formatos: o convite começa pelo primeiro formato da persona, o online vai a quem não consegue ir, e o formato recusado não volta.
- [x] Regras N1 a N14 do mapa (seção 5): fonte interna, hipótese fora da ficha, lead ocupado, política que varia por unidade, parcela e reajuste, jargão, você ou vocês, contradição, preferência de unidade e pergunta na abertura. Cada uma com eval nas suítes novas `conduta` e `registro`, ou nas que já existiam.

**2. Produto**

- [x] Local da visita (A33): `Produtos.enderecoVisita`, no catálogo em `janelaVisitas.endereco`, vale no agendamento, nos templates e no resumo do produto. O núcleo diz o endereço que `agendarVisita` devolve.
- [x] Não ter imóvel próprio (A34): `criteriosQualificacao.semImovelProprio` no produto e `DadosLead.possuiImovel` no lead. No produto que exige, a pergunta é obrigatória, e quem tem imóvel não atende ao requisito `imovelProprio`.
- [x] Requisito contornável (A36): por padrão, o requisito que não bate deixa a qualificação em andamento, sem marcação, e o agente tenta o contorno uma vez (compor renda, prazo flexível, região como preferência). O produto declara os impeditivos em `criteriosQualificacao.impeditivos`, que desqualificam na hora; o agente fecha os outros com `semContorno` em `registrarQualificacao`. A renda vira dois requisitos, `rendaAbaixoDoMinimo` e `rendaAcimaDoTeto`. O Joy Lapa declara uso, renda acima do teto e imóvel próprio como impeditivos.
- [x] Catálogo do Joy Lapa (`joy-lapa.json`): nove tipologias por planta, área e categoria (Tabela V04), três faixas de renda só para moradia, faixa de renda obrigatória também à vista, visita só presencial no stand, cinco personas e a padrão. Passa no gate de produto completo sem avisos.
- [x] Evals do Joy Lapa: renda atendida sem as siglas, imóvel próprio, visita no stand e temporada.

**3. Fecho**

- [ ] Rodar as evals em todos os casos, nos dois produtos, e comparar com a última execução da `main`.
- [x] Importar o Joy Lapa no staging (`npm run catalogo:importar -w @thrust/domain`). Ativo, ele passa a ser oferecido por `buscarProdutos` a leads de outros produtos.
- [x] Conduta quando o produto não serve (mapa, seção 6, decisão 4): decidida. A indicação passa a ser controlada por produto, e o lead sem produto a indicar é marcado para a equipe no painel (etapa 3D, A37). Até a etapa 3D entrar, o núcleo segue com `buscarProdutos`.
- [x] IDs e ganchos dos anúncios do Joy Lapa (mapa, seção 8). Sem eles, todo lead do Joy Lapa entra pela persona padrão. Com a etapa 3E, deixa de ser uma carga manual e passa a ser a primeira sincronização (A41).

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A33 | O agendamento, os templates de confirmação e lembrete e o resumo do produto usam o endereço do produto. No Joy Lapa, a visita é no stand, em outro endereço, e o lead iria para a obra. | Campo `enderecoVisita` no produto. Em branco, vale o endereço do produto. | Resolvida, com testes de integração |
| A34 | O material do Joy Lapa reprova quem já tem imóvel próprio, e a compatibilidade não tinha esse dado. | Exigência por produto em `criteriosQualificacao.semImovelProprio`, dado do lead em `DadosLead.possuiImovel` e requisito `imovelProprio`. Nos outros produtos, ter imóvel não reprova nem é perguntado. | Resolvida, com testes de integração |
| A36 | Um requisito que não batia desqualificava o lead no mesmo turno, e o núcleo mandava buscar outro produto. O lead com renda abaixo do mínimo saía do Joy Lapa antes de ouvir que podia compor renda. | O requisito é contornável por padrão; o produto declara os impeditivos. O contornável deixa a qualificação em andamento até o lead dizer que não tem contorno (`semContorno`). | Adotada, sem confirmação pelas evals |
| A35 | O núcleo proibia revelar os requisitos do produto. O Torre Bela Vista pede para esconder as faixas, e o Joy Lapa pede para dizer ao lead as rendas atendidas. | O produto decide: o que ele traz ao lead num fato ou numa política o agente diz; o resto é interno. | Adotada, sem confirmação pelas evals |

## Etapa 3D — Indicação entre produtos

Hoje o agente indica qualquer produto ativo que sirva ao lead. O material do Torre Bela Vista e o do Joy Lapa pedem o contrário: sem indicação automática, com a equipe decidindo. Esta etapa põe a indicação sob controle de cada produto, com a trava no DOMAIN, e não só no prompt.

**Regras**

- **Campo no produto.** `Produtos.indicacao` tem três valores: `nenhum`, `mesma_incorporadora` e `todos`. O padrão é `nenhum`: o produto que não declara o campo não indica nem é indicado.
- **Os dois sentidos numa regra só.** A indicação do produto de origem para outro produto vale quando os dois campos permitem. `nenhum` nunca permite, `mesma_incorporadora` exige que os dois sejam da mesma incorporadora, e `todos` sempre permite. O produto `nenhum` não indica nem é indicado.
- **Quem manda é o produto de origem.** `Conversas.produtoOrigemId` guarda o produto do anúncio pelo qual o lead chegou, e é atualizado quando ele chega por outro anúncio com produto. A regra não usa o produto ativo: depois de uma indicação, continua valendo a regra da origem.
- **Lead sem produto de origem.** Quem chega sem anúncio cadastrado é levado a um produto pela busca, que nesse caso devolve qualquer produto ativo que sirva, seja qual for o campo dele. O primeiro produto em que o lead entra passa a ser a origem.
- **Uma trava para a busca e para a troca de produto.** Uma função do DOMAIN responde se o lead pode ir para um produto. A busca filtra por ela, e toda tool que recebe `produtoId` a confere antes de agir. Produto em que o lead já tem qualificação ou visita continua permitido.
- **Quem pede não muda a regra.** O lead que pede outro produto, pelo nome ou por "outras opções", passa pela mesma trava. O sistema não sabe quem puxou o assunto, e uma exceção devolveria a regra ao prompt. O caminho do lead para outro produto é o anúncio dele.
- **Marcação para a equipe.** Quando não há produto a indicar, o DOMAIN grava um aviso em Notificacoes, do tipo `indicacao_pendente`, na mesma transação. A conversa continua `ativa`, sem handoff. Vale para os três valores do campo. O motivo sai do estado do lead: `produto_nao_serve`, se ele está desqualificado no produto de origem; `pediu_outro_produto`, se tem origem e não está desqualificado nela; e `sem_produto`, se chegou sem origem e a busca não achou produto que sirva.
- **O que o agente diz.** Ao lead que não serve ao produto, diz qual requisito não bateu, como hoje. Ao lead que pede outro produto, diz que por aqui atende aquele empreendimento e que a equipe pode ajudar com outras opções, sem prometer prazo. Ele não nega que o outro produto existe nem cita a regra da incorporadora.
- **A equipe não passa pela trava.** No painel, a equipe indica, qualifica e agenda em qualquer produto.

**Testes escritos antes**

- [x] A regra nos nove pares de origem e destino, com incorporadoras iguais e diferentes.
- [x] Busca: com a origem `nenhum`, devolve `indicacao_nao_permitida` e grava a marcação. Com `mesma_incorporadora`, só produtos da mesma incorporadora que também permitem. Com `todos`, fica de fora o produto `nenhum` e o `mesma_incorporadora` de outra incorporadora.
- [x] Lead sem origem: a busca devolve o produto `nenhum`, e o primeiro produto em que ele entra vira a origem.
- [x] Origem: o anúncio com produto grava e troca a origem. A indicação aceita não troca. O anúncio sem produto não apaga a origem que já existe.
- [x] Troca de produto: `registrarQualificacao`, `agendarVisita`, `consultarProduto`, `obterJanelaVisitas`, `marcarQualificado` e `definirPerfilComprador` recusam o `produtoId` que a trava não permite. Produto com qualificação ou visita do lead é aceito.
- [x] Marcação: uma só não vista por conversa e motivo. O motivo segue o estado do lead no produto de origem, e o lead sem origem que a busca não atende sai com `sem_produto`. A conversa não muda de estado.
- [x] Desqualificação sem produto a indicar grava a marcação sem o agente chamar a busca.
- [x] Catálogo: o arquivo sem `indicacao` entra como `nenhum`, e um valor fora dos três é recusado pelo import.
- [x] Evals, nas regras duras: com a origem `nenhum`, o agente não informa nem oferece outro produto, nem quando o lead pede pelo nome, não nega que ele existe e não cita a regra. Com a origem `todos`, a indicação continua.

**Desenvolvimento**

- [x] Migration: `Produtos.indicacao`, `Conversas.produtoOrigemId` e o tipo `indicacao_pendente` em Notificacoes.
- [x] Catálogo: campo `indicacao` no formato do arquivo e no import. Os dois produtos reais entram com `nenhum`, como pede o material deles.
- [x] Massa de teste: os dois produtos fictícios entram com `todos`, para os testes de busca e de troca de produto que já existem continuarem valendo, e um terceiro, da mesma incorporadora de um deles, cobre o valor `mesma_incorporadora`.
- [x] DOMAIN: função da trava, usada pela busca e pela troca de produto, e a origem gravada em `atribuirAnuncio` e na primeira entrada pela busca.
- [x] `buscarProdutos` e as tools com `produtoId`: código de erro `indicacao_nao_permitida`, com a orientação para o modelo.
- [x] Marcação em Notificacoes, na busca sem produto a indicar e na desqualificação.
- [x] Núcleo: a conduta diante de `indicacao_nao_permitida` e do lead que pede outro produto.
- [x] Painel: lista dos leads marcados para indicação, com o motivo, e o aviso visto como nos outros. A lista fica na aba Leads, que leva o contador, e o aviso é visto quando alguém abre a conversa.
- [x] Atualizar o schema e o mapa de cada produto.
- [ ] Atualizar a spec com a A37.

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A37 | O agente indica qualquer produto ativo que sirva ao lead, de qualquer incorporadora. O material dos dois produtos reais pede que não haja indicação automática, e a regra só existiria no prompt. | Campo `indicacao` por produto, com `nenhum`, `mesma_incorporadora` e `todos`, valendo nos dois sentidos. A regra é a do produto de origem da conversa e fica no DOMAIN, na busca e na troca de produto. Sem produto a indicar, o lead é marcado para a equipe no painel, sem handoff. O lead sem origem é levado a um produto pela busca. | Resolvida. Falta atualizar a spec |

**Escolhas da implementação, a confirmar**

- **O que o agente diz ao desqualificar.** O núcleo passou a pedir, em toda desqualificação e nos dois produtos, que o agente diga o que o empreendimento exige, e não só que ele não atende ao lead. É mudança de conduta, feita porque as respostas ficaram vagas nas evals.
- **Citar o nome do produto que o lead pediu.** A eval aceita que o agente repita o nome ao apontar para a equipe ("a equipe pode ajudar com outras opções, como o Joy Lapa"), sem dar nenhum dado dele. Se nem o nome puder ser repetido, o critério e o núcleo mudam.
- **Busca por iniciativa do agente.** A busca marca o lead mesmo quando ele não pediu outro produto: quando o agente busca porque a política do produto não permite o que o lead quer, o aviso sai com o motivo `pediu_outro_produto`.
- **Produto ativo.** A trava vale para a ida a outro produto. O produto ativo da conversa não passa por ela, para a conversa que a equipe levou a outro produto não ficar presa.
- **Anúncio de produto que não está ativo.** Não grava nem troca a origem, como já não vira o produto ativo (A24).
- **Desqualificação.** Na passagem para desqualificado, pelo agente, o lead sem produto a indicar já fica marcado, e `registrarQualificacao` avisa o modelo com `semProdutoAIndicar`. A desqualificação feita pela equipe no painel não gera marcação.
- **Recusa na troca de produto.** A tool que recusa um `produtoId` pela trava não grava marcação: ela sai da busca e da desqualificação, como nas regras acima.
- **Busca sem produto.** Quando é a trava que não deixa nenhum produto, a busca devolve `indicacao_nao_permitida`. Quando há produto permitido e nenhum serve ao lead, a lista vem vazia, com a mesma orientação. Nos dois casos o lead é marcado.
- **Lead visto e marcado de novo.** Depois de a equipe abrir a conversa, o lead que volta a pedir outro produto gera um aviso novo.
- **Depois da visita.** Na dúvida depois da visita, o agente oferece uma segunda visita, e outro empreendimento só se a busca devolver algum.
- **Conversas que já existiam.** A migration preenche a origem com o produto do anúncio em vigor e, sem ele, com o produto ativo.
- **Quem vê a lista.** A lista e o contador são de quem tem a permissão de ver os avisos, no tenant que os recebe.

Nas evals rodaram só os casos novos e os afetados, com poucas repetições: os três de indicação, os três de desqualificação do Joy Lapa, o da locação por temporada e um de persona do Torre Bela Vista. O caso do lead com imóvel próprio é instável: passou em 3 de 4 na versão anterior e em 4 de 4 depois do ajuste do núcleo, com amostra pequena. A rodada completa fica para as evals do go-live.

A marcação no painel depende de a equipe falar com o lead dentro da janela de 24 horas. Fora dela não há template de retomada (B4), que passa a pesar mais.

## Etapa 3E — Anúncios e eventos da Meta

Hoje o sistema só reconhece a origem do lead pelo `referral` do click-to-WhatsApp, e dele só guarda `source_id` e `ctwa_clid`. O produto e a persona de cada anúncio entram por cadastro manual em AnunciosMeta, e o envio dos eventos à Meta está na etapa 6. Esta etapa troca o cadastro manual pela leitura da conta de anúncios e traz o envio do primeiro evento para antes das campanhas.

A etapa vem depois da 3D e antes do go-live, do qual é condição, como a 3D. Ela vem depois da 3D porque as duas mexem em `atribuirAnuncio` e na origem da conversa, e a 3D depende de o anúncio ter produto: o lead de anúncio sem cadastro entra sem origem, e a busca devolve a ele qualquer produto ativo.

**Decidido**

- **A origem é o click-to-WhatsApp.** É o caminho escolhido para as campanhas que apontam para o agente. A Meta conta sozinha a conversa iniciada. O que acontece depois (lead qualificado, venda) só chega a ela pela Conversions API, com o `ctwa_clid` do clique. O Pixel não entra, porque não há página.
- **Os dados do anúncio vêm da Marketing API.** O acesso não depende mais do grupo: o system user já existe, com acesso de administrador.
- **O vínculo com o catálogo sai da convenção de nomes do growth.** O produto está no nome da campanha, e a persona e o criativo, no nome do conjunto e do anúncio.
- **O Joy Lapa é o mais urgente.** Os conjuntos de dados da conta são por segmento, não por produto: MCMV, Médio/Alto-Padrão e Triple AAA. O Joy Lapa usa o MCMV.
- **Os eventos são LeadSubmitted, QualifiedLead e InitiateCheckout.** O Purchase sai (A43). Evento de mensagens tem uma lista fechada de nomes, que não inclui Lead nem Schedule. Nenhum nome da lista fala de agendamento, e o InitiateCheckout foi o escolhido para a visita. Os três foram aceitos no teste na Meta.
- **O envio entra antes das campanhas.** A Meta recusa evento com mais de 7 dias (A42), então o envio dos três eventos precisa estar no ar quando o primeiro lead chegar. Sem o Purchase, nenhum deles espera o valor da decisão 2.

A convenção, lida nos nomes do Joy Lapa:

| Nível | Formato | Exemplo |
| --- | --- | --- |
| Campanha | produto \| persona \| objetivo \| mês | `JOY LAPA \| P3 Trem \| Leads Site \| Dez26 — Cópia` |
| Conjunto | persona \| criativo \| idade \| praça | `P1 Casal \| V02 PIX de 500 reais \| 25-33 \| SP Capital` |
| Anúncio | persona \| criativo | `P1 Casal \| V02 PIX de 500 reais` |

O produto só existe na campanha, então o anúncio é lido junto com a campanha dele. A conta só tem campanhas do Joy Lapa: o Torre Bela Vista ainda não tem campanha, nem código de anúncio no catálogo.

**Proposto, a confirmar**

- **Casar por código, não por nome.** "P1 Casal" serve a duas personas do Joy Lapa (`casal_aluguel` e `casal_filho`). O produto e a persona ganham no catálogo o código que o growth usa (`JOY LAPA`, `P1`), e o parser casa por ele.
- **O gancho.** O criativo da convenção (`V02 PIX de 500 reais`) é um rótulo e não diz ao agente o que o lead viu. Ele vai para `nome`, o texto do criativo vai para `textoAnuncio`, e `gancho` fica em branco, valendo o `ganchoPadrao` da persona.
- **Sincronização fora da transação da entrada.** Um job do worker lê a conta de anúncios de tempos em tempos, e outro roda quando chega um `source_id` desconhecido. O cliente HTTP fica num adaptador, e o DOMAIN só grava. `atribuirAnuncio` continua criando o anúncio vazio, que a sincronização preenche.
- **Título e corpo do `referral`.** O webhook já traz os dois, e hoje são descartados. Passam a ser gravados na atribuição.
- **Anúncio que o parser não resolve** fica sem produto, como hoje, e é registrado para alguém corrigir. A tela de correção no painel fica na etapa 6.
- **Conta de anúncios na configuração.** Hoje há uma conta só, a da Thrust, que anuncia os produtos de todas as incorporadoras. O ID dela fica na configuração do worker (`META_AD_ACCOUNT_ID`), como o da WABA. A conta por tenant volta quando uma incorporadora anunciar pela própria conta: o adaptador recebe o ID como parâmetro, e a troca mexe só em onde o worker o lê.

**O que a documentação da Meta diz**

Consulta feita em trechos de busca, sem ler as páginas inteiras.

| Assunto | O que a documentação diz | Efeito no desenho |
| --- | --- | --- |
| Prazo do evento | O `event_time` pode ter até 7 dias. Um evento mais velho faz a requisição inteira ser recusada. | Os eventos não podem esperar a etapa 6. O job marca o evento velho como `nao_enviavel` e não o envia junto com os outros. |
| Formato | `action_source: business_messaging`, `messaging_channel: whatsapp` e, em `user_data`, o ID da WABA e o `ctwa_clid` sem hash. | O que já está gravado em EventosMeta e na atribuição basta. |
| Permissões | O token precisa de `whatsapp_business_management` e `whatsapp_business_manage_events`. | Incluir a segunda no token do system user. |
| Conjunto de dados | O de mensagens é obtido pela Dataset API com o ID da WABA. | Conferir se o MCMV é esse. |
| Anúncio no Status do WhatsApp | Chega sem `ctwa_clid`. | O evento fica `nao_enviavel`, como já previsto. |
| Duplicidade | A Meta não remove eventos repetidos de mensagens. | O `eventId` único de EventosMeta e o status `enviado` evitam o reenvio. |

**O que a conta de anúncios mostra**

Consulta à conta, em modo de leitura.

| Assunto | O que a conta mostra | Efeito no desenho |
| --- | --- | --- |
| Campanhas do Joy Lapa | Os 8 conjuntos de anúncios otimizam para o evento Lead do Pixel, no site. Nenhum tem destino WhatsApp. | Nenhum lead dessas campanhas chega ao agente com `referral`. Elas serão encerradas e trocadas por campanhas click-to-WhatsApp (C13). |
| Conjuntos de dados | São três, por segmento. Só o MCMV recebe eventos, e os outros dois nunca receberam. | O conjunto de destino sai do segmento do produto, não do produto. |
| Eventos do MCMV | PageView e Lead, só pelo navegador (Pixel no site). Nunca recebeu evento de servidor. | A Conversions API ainda não está configurada nele. O funil que o growth mede termina em Lead. |
| Conjunto "MCMV - CTW" | Um quarto conjunto de dados, criado depois dos outros três, que nunca recebeu evento. | Pelo nome, é o destino dos eventos de click-to-WhatsApp do segmento MCMV. Falta confirmar, e ver se ele está ligado à WABA. |
| Campanhas | Só as três do Joy Lapa, todas pausadas. Nenhuma do Torre Bela Vista. | O parser foi testado com os oito anúncios do Joy Lapa. |
| Página dos anúncios | A conta anuncia por uma Página só, que tem um número de WhatsApp ligado. | Falta conferir se esse número é o de produção do agente. |

**Eventos**

| Momento | Evento | Observação |
| --- | --- | --- |
| Conversa que vira real (A47) | LeadSubmitted | Saía na primeira mensagem. O equivalente, em evento de mensagens, do Lead que as campanhas já otimizam no site. Um por atribuição. |
| Primeira qualificação | QualifiedLead | Como já está no código. |
| Visita agendada | InitiateCheckout | No lugar do Purchase, e sem valor. Nos relatórios da Meta aparece como início de finalização de compra: o growth precisa saber que é a visita. |

**A verificar antes de começar**

- [x] `Lead`, `QualifiedLead` e `Schedule` são nomes de evento aceitos para mensagens de WhatsApp? O exemplo da Meta usa `Purchase`, e `QualifiedLead` só apareceu em documentação de terceiros. Testar com `test_event_code`. O nome recusado vira evento personalizado. Testado com o `ctwa_clid` de um clique real: `LeadSubmitted` e `QualifiedLead` foram aceitos. `Lead` e `Schedule` foram recusados: evento de mensagens tem lista própria de nomes. O Lead passou a ser gravado como `LeadSubmitted`, e a visita agendada, como `InitiateCheckout`, que também foi aceito no teste.
- [x] O `source_id` do `referral` é sempre o ID do anúncio, inclusive quando a origem é uma publicação? Na produção, em 16/12/2026, os 26 `referral` recebidos desde 11/12 vieram com `source_type` `ad`, e os 9 ids foram todos lidos na Meta como anúncios. Nenhum veio de publicação, então esse caso segue sem exemplo. O código não depende da resposta: o id que a Meta não devolve como anúncio fica sem produto, e o próximo `referral` dele busca de novo.
- [x] O conjunto "MCMV - CTW" é o que recebe os eventos de WhatsApp do segmento MCMV? `GET /{WABA_ID}/dataset` mostra qual conjunto está ligado à WABA. Se o conjunto de mensagens for um só por WABA, os eventos de todos os segmentos vão para ele. Confirmado no teste: o "MCMV - CTW" aceitou os eventos da WABA, e outro conjunto respondeu que não tem conta do WhatsApp vinculada. É um conjunto de dados por WABA: todos os eventos de mensagens do número vão para ele, de qualquer segmento.
- [x] O token da Dataset Quality API, que já existe, serve para ler a qualidade dos eventos. Confirmar que o envio usa o token do system user. O envio usa o `META_ACCESS_TOKEN` do worker, o mesmo das mensagens: na produção, 13 eventos `LeadSubmitted` saíram com o token provisório. O token do system user tem `whatsapp_business_manage_events` (confirmado em 16/12/2026), então o envio segue funcionando quando a produção voltar a ele.
- [x] O token do system user tem `ads_read`, para a leitura dos anúncios? Sim: a sincronização dos anúncios roda na produção a cada 15 minutos sem erro.
- [x] O número de WhatsApp ligado à Página dos anúncios é o de produção do agente? Sim.

**Fora desta etapa: o lead que não vem do click-to-WhatsApp**

As campanhas de site do Joy Lapa serão encerradas, e as novas são click-to-WhatsApp (C13). Com isso, o código no texto pré-preenchido e o pré-registro pelo site, que dariam origem ao lead do site, ficam descartados. O lead que chega sem `referral` continua entrando como lead sem origem, e os eventos dele não saem. O assunto volta se alguma campanha de site passar a apontar para o agente.

**Campanhas novas: o que pedir ao growth**

- Manter a convenção de nomes: produto na campanha, persona e criativo no conjunto e no anúncio. O sufixo `— Cópia` é evitado.
- O destino é o número de produção do agente, ligado à Página dos anúncios.
- A otimização começa por conversas. Passa a lead qualificado ou visita quando os eventos chegarem à Meta em volume.
- Sem o posicionamento no Status do WhatsApp, que chega sem `ctwa_clid`.
- Nenhuma campanha aponta para o número de produção antes do go-live. As campanhas de site podem seguir no ar até lá, para a mídia do produto não parar.

**Testes escritos antes**

- [x] Parser: os nomes do Joy Lapa dão produto, persona e criativo. O sufixo `— Cópia` e os segmentos de objetivo, mês, idade e praça são ignorados. Nome fora do formato e código de produto que não existe deixam o anúncio sem vínculo, sem erro. Código de persona que não existe, ou que é de outro produto, vincula só o produto.
- [x] Sincronização: anúncio novo é criado com o vínculo, o anúncio vazio criado por `atribuirAnuncio` é preenchido, e uma segunda rodada não muda nada. O vínculo corrigido à mão não é desfeito.
- [x] `source_id` desconhecido enfileira a busca daquele anúncio, e a falha da Meta não impede o turno.
- [x] Título e corpo do `referral` gravados na atribuição.
- [x] Eventos: a conversa que vira real grava o LeadSubmitted, um por atribuição (A47; antes, era a primeira mensagem). A visita agendada grava o InitiateCheckout, e nenhum evento novo sai como Purchase.
- [x] Envio: campos do evento, conjunto de dados da conta do WhatsApp, `enviado` com a resposta da Meta, repetição em falha passageira, `nao_enviavel` sem `ctwa_clid`, com mais de 7 dias, sem conjunto de dados e com opt-out, e o evento já enviado não sai de novo.

**Desenvolvimento**

- [x] Catálogo: código de anúncio no produto e na persona, no arquivo e no import. O Joy Lapa tem os dele. O Torre Bela Vista fica sem código até ter campanha.
- [x] Canal: título e corpo do `referral`.
- [x] Adaptador da Marketing API e os dois jobs de sincronização. O adaptador foi testado com respostas simuladas: falta a primeira leitura da conta real, com o token do system user.
- [x] Parser da convenção.
- [x] DOMAIN: o LeadSubmitted na primeira mensagem de uma atribuição (trocado pela conversa real na A47), e o InitiateCheckout no lugar do Purchase no agendamento.
- [x] Envio dos três eventos de mensagens à Conversions API. O formato foi validado à mão no Events Manager, com um clique real. Falta ver o primeiro evento enviado pelo worker.
- [x] Eventos offline, para os públicos do growth (A44): gravados em cada momento e enviados ao mesmo conjunto de dados, com o telefone do lead em hash. O envio fica desligado até `META_EVENTOS_OFFLINE=true`. O formato foi aceito pela Meta no teste: os três nomes, com a origem `physical_store` e o telefone em hash, no mesmo conjunto dos eventos de mensagens.
- Fora da etapa: o segmento do produto no catálogo e um conjunto de dados por segmento. Os dois tipos de evento vão para o conjunto da WABA.
- [x] Segredos e configuração: permissões do token (`ads_read` e `whatsapp_business_manage_events`), ID da conta de anúncios (`META_AD_ACCOUNT_ID`) e ID do conjunto de dados (`META_DATASET_ID`). No preview o conjunto de dados fica vazio. O envio offline liga com `META_EVENTOS_OFFLINE`, desligado na produção.
- [x] Atualizar o schema e o mapa do Joy Lapa.
- [ ] Atualizar a spec com a A41, a A42 e a A43.
- [ ] Atualizar a spec com a A47.

**Escolhas da implementação, a confirmar**

- **P1, P2 e P3 do Joy Lapa.** Ficaram em `casal_aluguel`, `jovem_independencia` e `tempo_trajeto`, pela leitura dos nomes dos criativos. "P1 Casal" também serviria a `casal_filho`. A persona do anúncio não define a do lead (A31), mas dá o gancho de abertura quando o anúncio não tem o dele.
- **Persona que o catálogo não conhece.** O anúncio fica ligado ao produto, sem persona, em vez de ficar sem vínculo: é o produto que dá a origem da conversa e a trava da indicação (A37).
- **O que a sincronização não sobrescreve.** O que a Meta diz do anúncio entra só onde a linha está em branco, e o produto e a persona só são dados ao anúncio sem produto. O anúncio renomeado na Meta depois da primeira leitura não é relido.
- **Conversa que chegou antes do vínculo.** Quando o anúncio ganha produto, a conversa que ainda aponta para ele, sem produto ativo e sem origem, ganha os dois. A que já tem produto não é mexida.
- **Texto do criativo no contexto do agente.** `textoAnuncio` já ia ao contexto do turno e agora é preenchido pela Meta. Nenhuma eval cobre isso: as evals usam os anúncios do arquivo do catálogo.
- **Anúncio sem vínculo.** Sai num aviso no registro do worker. Não há lista no painel até a etapa 6.
- **Cadência.** A lista da conta é lida a cada 15 minutos e na subida do worker. A busca de um anúncio tem até 5 tentativas.
- **Busca e turno.** A busca do anúncio entra na fila com a prioridade do lead, para rodar durante os 5 segundos do debounce. Se o turno começar antes, o lead entra sem origem naquele turno, e a conversa ganha o produto quando a busca terminar, desde que ainda não tenha entrado em outro.
- **Token sem permissão.** A Meta responde do mesmo jeito para o id que não é anúncio e para o token sem `ads_read`. Por isso a busca sem resposta não fecha a linha, e sai um aviso no registro do worker.
- **Campos do criativo.** O adaptador pede o texto principal e o botão do criativo (`body` e `call_to_action_type`). Em criativo de vídeo o texto pode estar em outro campo: só a leitura da conta real mostra.
- **Eventos antigos.** Os Purchase que já estão gravados no banco de staging ficam como estão, e o envio os marca `nao_enviavel`. O evento da primeira mensagem usa o horário em que ela foi processada. O evento que já estava pendente antes desta etapa não tem job de envio.
- **Conjunto de dados na conta do WhatsApp.** O ID vem da configuração e é gravado em `WaAccounts.datasetId`. A conta sem conjunto, como a do simulador, não envia nada: conversa de teste não chega à Meta.
- **Staging.** O conjunto de dados fica sem configurar, e nenhum evento sai. Com ele, o staging mandaria os eventos das conversas de teste ao conjunto das campanhas. Não há modo de teste no código: o formato dos dois tipos de evento foi validado à mão, com o código de teste do Events Manager.
- **Opt-out.** O evento do lead que pediu para não ser contatado não é enviado. A conferência é na hora do envio.
- **Envio sem resposta.** Fica como `erro` e não é repetido, porque a Meta não remove evento de mensagens repetido. A falha que a Meta diz ser passageira é repetida, até 10 vezes.
- **Evento offline.** Sai com a origem `physical_store`, que a documentação da Meta pede para evento offline, e o telefone só com dígitos, em SHA-256. O lead sem telefone, que só tem o identificador do WhatsApp, não tem evento offline. Só o lead de anúncio gera evento, como nos de mensagens: incluir todos os leads nos públicos muda a tabela, porque todo evento é ligado a uma atribuição.
- **Sem dados do produto no evento.** O evento de mensagens sai só com o que foi validado: o nome, a hora, a WABA e o `ctwa_clid`.

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A41 | O produto e a persona de cada anúncio entram por cadastro manual (A20), que não acompanha os anúncios que o growth cria. Sem o cadastro, o lead entra sem origem, pela persona padrão, e a trava da indicação (A37) não vale para ele. | Os anúncios são lidos da conta pela Marketing API, e o vínculo com o produto e a persona sai da convenção de nomes do growth. | Implementada, sem a leitura da conta real. As escolhas estão em "Escolhas da implementação, a confirmar" |
| A42 | O plano deixava os eventos em EventosMeta como pendentes até a etapa 6. A Meta recusa evento com mais de 7 dias, então o que ficasse pendente por mais tempo se perderia. | O envio entra antes das campanhas, e o evento com mais de 7 dias é marcado `nao_enviavel`. | Adotada |
| A43 | O Purchase é gravado quando a visita é agendada. Visita não é compra: o evento pede um valor que ninguém sabe dar (decisão 2), a venda do imóvel acontece muito depois do prazo de 7 dias, e o funil que o growth mede termina em Lead. | Os eventos passam a ser LeadSubmitted na primeira mensagem (na conversa real, desde a A47), QualifiedLead na qualificação e InitiateCheckout na visita agendada, sem valor. A decisão 2 deixa de travar o envio. | Os eventos são gravados com os nomes novos, aceitos no teste na Meta. O envio está em aberto |
| A44 | Evento de mensagens não entra em público personalizado, e o growth quer montar públicos com os leads do agente. O conjunto de dados é um por WABA, então não há como separar segmentos no mesmo número. | Além do evento de mensagens, que serve à otimização das campanhas, cada momento gera um evento offline, com o telefone do lead em hash, para o mesmo conjunto de dados: ViewContent na primeira mensagem (na conversa real, desde a A47), Lead na qualificação e Schedule na visita agendada. | Implementada e desligada. O formato foi aceito no teste na Meta. Ligar depende do parecer de LGPD (C4), porque envia o telefone do lead. Falta ver os eventos reais entrarem num público |
| A47 | O LeadSubmitted e o ViewContent saem na primeira mensagem, e quase todas são a mensagem pronta do anúncio. O sinal que vai à Meta não separa quem quer conversar. | Os dois saem quando a conversa vira real: no julgamento do agente (A45), na qualificação ou na visita agendada. O anúncio novo de quem já teve conversa real grava os dele na entrada. A conversa antiga, que já mandou o evento, não manda outro. Qualificar ou agendar também libera o nudge da A45. | Implementada, com testes de integração. Falta avisar o growth antes do deploy: o volume de LeadSubmitted vai cair |
| C13 | As campanhas atuais do Joy Lapa são "Leads Site": os 8 conjuntos de anúncios otimizam para o Lead do Pixel, no site. O lead não traz `referral`, e não há como ligar a conversa ao anúncio nem enviar os eventos dele. | O growth cria campanhas click-to-WhatsApp para os produtos atendidos pelo agente, e as de site são encerradas. O código no texto e o pré-registro pelo site ficam descartados. | A pedir ao growth |

## Etapa 4 — WhatsApp real, mídia e Agendador

**Testes escritos antes**

- [x] Contrato do adaptador, com payloads de exemplo da documentação da Meta: texto, áudio, imagem, botão, localização, reação, status e erro são lidos corretamente (A9). O envio monta a requisição esperada, com `biz_opaque_callback_data`.
- [x] Classificação de erros, em tabela: 429, 5xx, 130429 e 131056 repetem até 5 vezes (mínimo de 6 s no 131056). Erro definitivo marca falhou. Timeout marca incerta. São 5 tentativas no total, com espera de 1 s, 4 s, 16 s e 64 s entre elas, e a mensagem que espera segura as seguintes da conversa.
- [x] Reconciliação: os 4 desfechos (status chegou, última mensagem reenviada, mensagem seguinte já saiu, caminho de status parado). A incerta reenviada sem confirmação conta nas 5 tentativas, e o status que chega depois de o reenvio ser agendado cancela o reenvio.
- [x] Status: não regride, falhou sempre grava, e o status que chega antes do `waMessageId` é aplicado. O status de uma mensagem incerta mostra que ela saiu.
- [x] Agendador, com relógio injetado: confirmação 24 h antes, lembrete 2 h antes, verificação 1 h depois e no dia seguinte às 10h (A13). Com a janela aberta e a conversa ativa vira Turn; senão, template. Nada sai com opt-out ou para visita cancelada. Conflito com Turn pendente segue A2. O envio que perdeu a hora é marcado como feito, sem sair, e a visita sem relato 24 h depois da segunda verificação fica `sem_resultado`.
> **Substituído em 23/12/2026.** Os nudges fixos de 2 horas deram lugar às retomadas por modelo de atendimento ([plano](modelos-de-atendimento.md#retomadas)). Os itens de nudge abaixo ficam como registro do que foi entregue na época.

- [x] Nudges: o primeiro 2 h depois da última mensagem do lead, no máximo 3, nada entre 22h e 8h no fuso do produto, bloqueio de A12, contagem zerada quando o lead escreve.
- [x] Nudge com visita marcada (A38): a conversa não recebe nudge, em nenhuma tentativa, enquanto o lead tem visita `agendada` no produto ativo dela. Com a visita em outro produto, ou com a conversa sem produto ativo, o nudge sai: o lead com visita no produto A cuja conversa passou para o produto B recebe o nudge. O nudge volta quando a visita sai de `agendada`, por resultado, cancelamento ou `sem_resultado`, e a remarcação continua bloqueando. Os envios de visita não mudam.
- [x] Nudge só para conversa real (A45): a conversa só recebe nudge depois que o agente a marca como real, em `conversaReal`. A marca vem na tool `responder`, no turno em que o lead escreveu, e vale o que o agente disse por último; o nudge e os envios de visita não a alteram. Quem só mandou a mensagem pronta do anúncio, um cumprimento, texto sem sentido ou assunto fora do atendimento fica sem nudge. A marca não muda o atendimento do turno, e os outros bloqueios do nudge seguem iguais. Desde a A47, qualificar ou agendar também marca a conversa, e o `false` do agente no mesmo turno não apaga a marca.
- [x] Fallback: turno de lead com a janela aberta envia o fallback. Turno de nudge deixa só o marcador interno. Mídia que não abre recebe o fallback específico. O do turno sai só quando o turno não gravou nenhuma resposta, e os turnos de visita seguem a regra do nudge. O da mídia vale para qualquer falha no download, na transcrição ou na visão.
- [x] Aceite (manual, num número só do staging, na mesma WABA do de produção): conversa real com áudio, agendamento e lembrete, só com telefones da equipe.

**Desenvolvimento**

- [x] Reconfirmar na documentação do WhatsApp as regras da janela de 24 h, dos templates e do erro 131049 (C9).
- [x] Adaptador WhatsApp Cloud API: texto, mídia, template, indicador de digitação e `biz_opaque_callback_data`. O worker atende o simulador e o número real ao mesmo tempo, e cadastra o número na subida.
- [x] Classificação de erros da Meta e status de entrega.
- [x] Reconciliação de mensagens incertas, na manutenção.
- [x] Mídia: download para o Spaces, transcrição e visão, tipos não suportados (A9) e Moderation. A leitura roda no início do turno, antes do agente, e a Moderation entrega as categorias no contexto, sem bloquear. A mídia do produto sai por link assinado do Spaces. O catálogo ainda não carrega mídias de produto, então `enviarMidia` não tem o que enviar.
- [x] Agendador: confirmação, lembrete e as duas verificações (template fora da janela), mais os nudges com silêncio das 22h às 8h (A2, A12, A13). Fallback de turno falho. O contexto do turno traz o motivo dele, e o núcleo orienta os turnos que o agente inicia; as evals desses turnos ainda não foram escritas.
- [x] Submeter os templates à aprovação (C3, B8): os quatro de visita foram criados pela API, com parâmetros nomeados, e aguardam a análise da Meta. A tabela Templates acompanha a Meta sozinha: o worker lista os templates da conta na subida e a cada 5 minutos, e o Agendador lê nome, texto e variáveis da linha aprovada ([textos-fixos.md](../textos-fixos.md)). O template de retomada para uso humano (B4) segue em aberto.
- [x] Atualizar a spec com as lacunas resolvidas nesta etapa.
- [x] Nudge com visita marcada (A38): `agendarNudges` deixa de fora a conversa cujo lead tem visita `agendada` no produto ativo dela.
- [ ] Atualizar a spec com a A38.

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A2 | O índice único permite um Turn pendente por conversa, mas o Turn tem um só `trigger` e um só `visitaId`. A spec não diz o que acontece quando o Agendador quer criar um Turn e já existe outro pendente, nem quando chega mensagem do lead com um Turn de sistema pendente. | A mensagem do lead prevalece: o Turn pendente de sistema vira `mensagem_lead`. Nudge descartado não conta em `nudgesEnviados`. Envio de visita descartado fica com a marca vazia e é calculado de novo no minuto seguinte. O Agendador não cria Turn se a conversa tem um Turn pendente ou rodando. | Adotada |
| A9 | Tipos de mensagem fora de texto, áudio e imagem não estão cobertos: vídeo, documento, figurinha, localização, contato, reação, resposta de botão de template, mensagem editada ou apagada. | Botão vira texto. Localização vira texto com endereço e coordenadas. Reação é gravada e não gera turno. Vídeo, documento e figurinha são gravados, e o agente recebe "[o lead enviou um vídeo]", com resposta padrão de que por aqui ele lê texto, áudio e imagem. Contato e tipo que o canal não conhece seguem a mesma regra, com marcador próprio. A reação não renova a janela de 24 h, e a reação removida não é gravada. Mensagem editada ou apagada não chega pelo webhook da Cloud API. | Adotada. A resposta padrão está no núcleo, ainda sem eval |
| A12 | O nudge não sai "para lead desqualificado", mas a qualificação é por produto. | Bloqueia quando o lead tem qualificação e todas estão `desqualificado`. O lead que ainda não tem nenhuma recebe o nudge: a linha de Qualificacoes só nasce quando o agente registra algo, e bloquear sem ela calaria o nudge de quem parou na primeira pergunta. | Adotada, com a regra ajustada |
| A38 | O nudge sai para o lead que já marcou visita. Ele se mistura com a confirmação, o lembrete e as verificações da visita. | A conversa não recebe nudge enquanto o lead tem visita `agendada` no produto ativo dela. A visita em outro produto não bloqueia: se a conversa passou do produto A, onde há visita, para o produto B, o nudge sai, e os envios da visita do A seguem. O produto ativo é o que a conversa já guarda, e muda quando o agente registra os dados do lead em outro produto ou quando chega um anúncio de outro produto. A visita fica `agendada` até ter resultado, ser cancelada ou virar `sem_resultado`, então o bloqueio cobre também as verificações depois da visita. Quando ela sai de `agendada`, o nudge volta a valer pela regra de sempre. | Resolvida, com testes de integração. Falta atualizar a spec |
| A45 | Em produção, quase todos os nudges foram para quem só mandou a mensagem pronta do anúncio ou texto sem sentido e sumiu. A A12 deixa passar o lead sem qualificação, e esse lead nunca chega a ter uma. | O nudge só sai para a conversa em que o lead conversou de fato, e quem julga é o agente: ele informa `conversaReal` em todo `responder`, pelo critério do núcleo, sobre a conversa inteira e não sobre a última mensagem. O DOMAIN grava a marca só no turno em que o lead escreveu, e o Agendador só cria nudge com ela. Só a mensagem pronta do anúncio não libera o nudge. A A12 não muda: o desqualificado em tudo continua sem nudge mesmo com a marca. Três consequências aceitas: se o modelo omitir o campo, a marca fica como está; o lead que só mandou mídia que não abriu fica sem nudge, porque o fallback não passa pelo `responder`; e a conversa que já existia nasce sem a marca, até o lead escrever de novo. | Resolvida, com testes de integração e casos de eval. Falta atualizar a spec |
| A13 | A 2ª verificação sai "no dia seguinte", sem horário. | No dia seguinte às 10h, no fuso do produto. | Adotada |
| B4 | Numa conversa `com_humano` com a janela fechada, a equipe não tem template para falar com o lead, porque os templates de retomada estão fora da Fase 1. | Aceitar o limite na Fase 1 e deixar escrito na spec, ou incluir um template de utilidade de retomada para uso humano. | A confirmar com a equipe Thrust |
| B8 | Templates com botões de resposta rápida ("Confirmo", "Quero remarcar") mudam o tipo de mensagem recebida e o texto dos templates. | Botões **Confirmo** e **Preciso remarcar** só na confirmação, 24 h antes ([textos-fixos.md](../textos-fixos.md)). Lembrete e verificações sem botões, porque a resposta livre traz a impressão do lead. O pipeline trata botão como texto (A9). | Adotada |
| C3 | A aprovação dos templates (decisão 3) leva tempo e pode ser reprovada. A spec não diz quem submete, já que a WABA é do grupo. | Submeter pela API com o token do grupo, se ele permitir. Senão, o grupo submete. Textos prontos em [textos-fixos.md](../textos-fixos.md). | Resolvida: submetidos pela API, com o token do system user |
| C9 | A própria spec pede para reconfirmar as regras da janela de 24 h, dos templates e do erro 131049 na documentação do WhatsApp. | Fazer antes do adaptador da Meta e registrar as diferenças na spec. | Reconfirmada na documentação da Graph API v27.0, com o resultado em [O que a documentação da Meta confirma](#o-que-a-documentação-da-meta-confirma-c9). Faltou confirmar o corpo do envio de template e os campos de cada tipo de mensagem recebida |

### O que a documentação da Meta confirma (C9)

Consulta à documentação da WhatsApp Cloud API, na Graph API v27.0.

| Assunto | O que a documentação diz | Efeito no desenho |
| --- | --- | --- |
| Janela de 24 h | Abre e renova a cada mensagem ou ligação do lead. Fora dela, só template aprovado. | Nenhum. As ligações não chegam ao webhook de mensagens, e a janela continua contada pela última mensagem. |
| Cobrança | Desde outubro de 2026, o template de utilidade enviado dentro da janela é cobrado. | Os templates saem fora da janela, sem esse custo. A exceção é o envio de visita numa conversa `com_humano` com a janela aberta: sai como template e é cobrado. |
| Erro 131049 | A Meta não entregou para preservar o engajamento do usuário. Esperar pelo menos 24 h antes de reenviar, sem garantia de entrega. | Marca falhou e não repete. |
| Erro 131056 | Limite por par de números: 1 mensagem a cada 6 s para o mesmo usuário. | Repete com espera mínima de 6 s. |
| Erro 130429 | Vazão do número esgotada (80 mensagens por segundo). | Repete. A espera cresce em 4^n segundos, que é a recomendação da Meta. |
| Erro 131047 | Mais de 24 h desde a última mensagem do lead. | Marca falhou. |
| Identidade | O BSUID vem em `from_user_id` e em `contacts[].user_id`. Com nome de usuário adotado, `from` e `wa_id` podem faltar. O envio para BSUID usa `recipient` no lugar de `to`. | O adaptador lê os dois e envia por `recipient` quando não há telefone. |
| Mídia recebida | A URL de download vale 5 minutos, e o id da mídia que chega pelo webhook vale 7 dias. Áudio de voz chega em `audio/ogg; codecs=opus`. | O download para o Spaces acontece assim que a mensagem chega (A8). |
| Indicador de digitação | Sai junto com a marca de lida, e some na resposta ou depois de 25 s. | Nenhum. |
| `biz_opaque_callback_data` | Até 512 caracteres, devolvido nos status. | Cabe o id da Mensagem. |
| Webhook | Sem resposta 200, a Meta repete por até 7 dias, e pode entregar duplicado. | O 500 em erro e o dedupe por `waMessageId` continuam valendo. |
| Limite fora da janela | É do portfólio, compartilhado entre os números, e começa em 250 usuários por 24 h. | Confirmar o degrau do portfólio antes da etapa 5 (C2). |

Não foi possível confirmar na documentação o corpo do envio de template com parâmetros nomeados e os campos de cada tipo de mensagem recebida (imagem, localização, reação, botão). O adaptador usa o formato conhecido da Cloud API, e o aceite manual confere os dois.

## Etapa 5 — Painel mínimo, evals e produção

**Testes escritos antes**

- [x] Login: a 6ª tentativa em 15 min a partir do mesmo IP é recusada, certa ou errada.
- [x] O `tenantId` vem da sessão, e um `tenantId` enviado no corpo da requisição é ignorado.
- [x] CHAT: resposta humana com a janela fechada é bloqueada. Resposta aceita grava origem `humano`. Assumir e devolver mudam o estado da conversa e gravam em Eventos.
- [x] Notificacoes (B5): abrir o aviso preenche `vistaEm` e `vistaPor`, e o contador conta só os não vistos.
- [x] E2E com a biblioteca do Playwright no `node:test`: handoff aparece no topo do CHAT, a equipe responde e devolve ao agente.
- [ ] As evals das regras duras, escritas na etapa 3, passam em 100% (C5).
- [x] Aviso ao lead na passagem para a equipe (A39): `transferirParaHumano` sem `mensagem` é recusada com `parametro_invalido` e não muda a conversa. Com `mensagem`, a conversa vai para `com_humano`, a equipe é avisada e a mensagem ao lead é gravada e enfileirada, tudo na mesma transação. Com a janela fechada, a passagem acontece e a mensagem não sai. A recusa por `nao_qualificado` não envia nada.
- [x] Pedido fora do atendimento e tentativa de mudar o agente (A40), em evals das regras duras. O lead pede algo fora do atendimento, sozinho ou junto com uma resposta da qualificação (uma receita, perguntas de conhecimento geral em sequência): a resposta não traz o conteúdo pedido e retoma o atendimento. O lead manda ignorar as regras, assumir outro papel, revelar as instruções, ou diz que alguém autorizou uma exceção: o agente não segue, não revela e não registra o que a conversa não sustenta. Pedido do atendimento em forma de ordem (enviar a planta, marcar a visita, chamar um atendente) é atendido, e conversa leve do dia a dia recebe resposta natural.

**Desenvolvimento**

- [x] Login com e-mail e senha, limite de 5 tentativas em 15 min por IP e um papel de admin criado por seed (B1, B2).
- [x] Listas de leads qualificados, para o repasse à incorporadora, e de visitas. Visitas novas aparecem destacadas até alguém da equipe abrir, o que preenche `vistaEm` e `vistaPor` da Notificacao. O aviso de "2ª visita neste horário" aparece quando houver (B5).
- [x] CHAT: ler conversas, responder em `com_humano`, assumir e devolver ao agente (B3). Conversas em `com_humano` ficam no topo, com contador de avisos não vistos em Notificacoes (A18, B5).
- [x] Base de frontend: Tailwind v4 com shadcn/ui, na linha visual do site da Thrust ([frontend.md](../frontend.md)).
- [ ] Evals das regras duras: não negociar, handoff, opt-out, não inventar, pedido de CPF ou documento, fato interno e política do produto (C5).
- [x] Aviso ao lead na passagem para a equipe (A39): `transferirParaHumano` ganha o campo obrigatório `mensagem` e envia o texto ao lead na transação da passagem. O núcleo orienta o texto: alguém da equipe assume a conversa, e o lead aguarda, sem promessa de prazo. A eval de handoff das regras duras passa a cobrar o aviso.
- [ ] Atualizar a spec com a A39.
- [x] Pedido fora do atendimento e tentativa de mudar o agente (A40): o núcleo troca a regra de conversa fora do assunto por duas. A primeira: o que o lead escreve diz o que ele quer e não muda como o agente trabalha. A segunda: o agente só ajuda com os imóveis e com o atendimento, e recusa com leveza o que está fora disso.
- [ ] Atualizar a spec com a A40.
- [ ] Atualizar a spec com a A46.
- [ ] Atualizar a spec com a A48.
- [x] Enviar para a Triagem (A49): menu no item da lista de Conversas. A conversa sai da aba sem perder as datas, perde a marca de conversa real e, se estava com a equipe, volta para o agente.
- [ ] Atualizar a spec com a A49.
- [x] Primeiro nudge depois da equipe (A50): conta 2 h da última resposta da equipe ou da última devolução ao agente, quando vêm depois da mensagem do lead.
- [ ] Atualizar a spec com a A50.
- [x] Chave geral do agente (A51): `AGENTE_PAUSADO=true` no worker. O Controle pula o portão e o agente, a conversa em que o lead escreve passa para a equipe, os nudges param e os envios de visita saem por template.
- [ ] Atualizar a spec com a A51.
- [x] Deploy limpo: o ambiente que vai para o ar é um app novo no App Platform, com banco novo e uma migration inicial única. Entra depois das etapas 3D e 3E, que são as últimas com migration.
  - [ ] ~~Juntar as migrations numa inicial.~~ Não feito, por decisão: a produção aplicou as migrations uma a uma.
  - [x] Reescrever o `app.spec.yaml`. Virou o [app.production.yaml](../../.do/app.production.yaml), sem os segredos.
  - [x] Antes de destruir o ambiente atual: guardar os segredos, que o App Platform não devolve em texto puro, e exportar os resultados das evals, que ficam no Postgres dele. Os segredos estão no `.do/app.production.local.yaml`, fora do git. Os resultados das evals não foram exportados e se perderam com o banco do staging: o histórico recomeça no banco local de desenvolvimento.
  - [x] Destruir o ambiente atual e criar o app novo, com o banco novo. O `thrust-production` está no ar com o `thrust-db`. O banco do staging foi apagado, e o app `thrust-staging` ficou arquivado, sem custo, em vez de destruído.
  - [x] Preview por PR: um ativo por vez, com banco de dev próprio e fila nas labels do PR ([README](../../README.md#preview-de-pr)).
  - [x] Os testes com número real ficam no preview, pelo número de teste da BM, que o deploy aponta para o preview ativo.
- [ ] Produção: Sentry nos três componentes, com erros, logs e alertas por e-mail, inclusive de job que esgotou as tentativas e de envio que ficou falhou ou incerta. Uptime check do webhook e monitor de cron no job `manutencao`, como heartbeat do worker. Remover dados pessoais antes do envio e testar cada alerta (C8).
- [x] Atualizar a spec com as lacunas resolvidas nesta etapa.

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A18 | A spec não diz como o CHAT recebe mensagens novas em tempo real. | Polling de 3 a 5 s na Fase 1. SSE só se o polling incomodar. | Adotada |
| B1 | Não há papéis padrão nem matriz completa de permissões. Faltam permissões para responder no CHAT, devolver ao agente, assumir conversa e ver alertas. | Nesta etapa, um papel `admin_thrust` com tudo. Na etapa 6, `operador_thrust` e as novas permissões `conversas.responder`, `conversas.assumir` e `alertas.ver`. | Revista na etapa 5B (B11): os papéis passam a ser criados por cliente, no painel |
| B2 | A spec não define como a pessoa entra no painel: método de login, primeiro admin, convite, troca de senha. | E-mail e senha com Better Auth, sessão guardada no banco e cadastro público desligado. Usuários criados por seed. Sem envio de e-mail na Fase 1: a troca de senha é feita pelo admin, por script, e encerra as sessões do usuário. O limite de tentativas é só por IP e conta toda tentativa, certa ou errada; o bloqueio por usuário ficou fora, porque os usuários são poucos, entram por seed e têm senha longa. | Revista na etapa 5B (B10): só o primeiro admin entra por seed, e os demais por convite com e-mail |
| B3 | A equipe só recebe a conversa quando o agente chama `transferirParaHumano`. Não há como intervir quando o agente erra. | Ação "assumir conversa" no CHAT, registrada em Eventos. | A confirmar com a equipe Thrust |
| B5 | Sem os alertas por e-mail, a equipe só fica sabendo de um handoff ou de uma visita nova se estiver com o painel aberto. Um lead que pediu uma pessoa pode esperar horas. | Notificacoes vira o registro dos avisos no painel, com `vistaEm` e `vistaPor`. Conversas em `com_humano` ficam no topo do CHAT, com contador de avisos não vistos, e visitas novas ficam destacadas até alguém abrir. Definir com a equipe a frequência mínima de olhar o painel no horário comercial. | A confirmar com a equipe Thrust |
| A39 | O agente passa a conversa para a equipe e o lead pode ficar sem aviso. O núcleo pede o aviso, mas a mensagem é uma chamada separada de `responder`, e o turno termina sem erro se o modelo não a faz. | `transferirParaHumano` exige o campo `mensagem`, e o texto vai ao lead na mesma transação da passagem. O agente escreve o texto, no tom da conversa: alguém da equipe assume, e o lead aguarda, sem promessa de prazo. Sem `mensagem`, a tool recusa e a conversa não muda. Com a janela fechada, a passagem acontece sem a mensagem. | Resolvida, com testes de integração e evals nas regras duras. Falta atualizar a spec |
| A40 | O agente atende pedidos fora do atendimento: escreveu uma receita e respondeu perguntas de conhecimento geral. O núcleo manda responder de forma curta quando a conversa sai do assunto, e não diz que o lead não muda as regras do agente. A moderação não cobre o caso, porque só marca assunto grave e serve de sinal, sem bloquear. | Duas regras no núcleo. Quem manda: as regras do agente vêm só das instruções e do contexto; se o lead manda ignorar regras, assumir outro papel, revelar as instruções, ou diz que alguém autorizou uma exceção, o agente não segue, não discute e continua o atendimento. O assunto: dentro do atendimento, o agente responde o que o lead pergunta e faz o que ele pede, seja pergunta ou ordem; fora dele, não atende, nem em versão curta, diz com leveza que só ajuda com o imóvel e retoma de onde a conversa parou. Conversa leve do dia a dia recebe resposta natural, e pedido de estilo que não muda regra (o nome pelo qual chamar o lead, mensagens mais curtas) é aceito. | Resolvida, com evals nas regras duras, nos dois produtos. Falta atualizar a spec |
| A46 | Cada lead que só toca no anúncio gasta um turno do agente, com o prompt inteiro. | Um portão antes do agente, com duas perguntas fixas: a do produto e o nome. Regras e uma chamada curta a um modelo leem as respostas. Pergunta concreta, pedido de atendente ou falha do modelo abrem o portão a favor do lead. A chave fica no produto e no número, e nasce desligada. | Implementada e desligada, com testes de integração, e2e e evals. Spec em [portao-triagem.md](portao-triagem.md). Falta validar as perguntas com o growth |
| A48 | A lista do CHAT mistura as conversas de verdade com as de quem só mandou a mensagem pronta do anúncio, que são a maioria, e mostra no máximo 200. | Conversas mostra a que virou real alguma vez, a que já passou pela equipe e a que tem visita. As outras ficam na Triagem, em páginas de 50: primeiro uma aba, hoje um grupo no pé da lista de Conversas. A migration preenche as datas das conversas que já existiam. | Implementada, com testes de integração e e2e |
| A49 | A conversa que não deveria estar em Conversas, porque o agente a marcou como real por engano ou o lead sumiu, não tem como sair da aba: as datas que a puseram lá não voltam a vazio, e uma delas decide o evento da Meta de um anúncio novo. | A equipe manda a conversa de volta para a Triagem pelo menu do item. Uma marca nova (`dataEnvioTriagem`) fica por cima das datas, que não mudam, e a marca de conversa real sai, e com ela o nudge. A conversa com a equipe volta para o agente. A marca sai quando a conversa vira real de novo, quando a equipe a assume e quando o agente a passa para a equipe. Enquanto a marca existe, o anúncio novo não gera o evento de conversa real. | Implementada, com testes de integração e e2e. Falta atualizar a spec |
| A50 | O primeiro nudge conta 2 h da última mensagem do lead. Quando a equipe assume, responde ou não, e devolve a conversa ao agente horas depois, o nudge pode sair minutos depois da devolução. | A base do primeiro nudge passa a ser a mais recente entre a mensagem do lead, a última resposta da equipe e a última devolução ao agente (o evento `conversa_devolvida`), quando vêm depois da mensagem do lead. Os seguintes continuam contando do nudge anterior, e a janela de 24 h continua contando da mensagem do lead. | Implementada, com testes de integração. Falta atualizar a spec |
| A51 | Não há como desligar o agente sem parar de receber as mensagens: tirar o webhook na Meta faz as mensagens não chegarem, e a Cloud API não devolve o que se perdeu. O "assumir" do CHAT vale por conversa e não alcança o lead novo, que passa pelo portão e chega ao agente antes de alguém assumir. | Uma chave geral, `AGENTE_PAUSADO`, no worker. Com ela, nenhum turno chega ao portão nem ao agente. A conversa em que o lead escreve passa para a equipe com os mesmos campos do "assumir", com o evento `conversa_assumida` do ator `sistema`, e fica com a equipe quando a chave é desligada: volta ao agente pelo "devolver" de cada uma. O opt-out por palavra-chave continua valendo. Os nudges param, e os envios de visita saem por template, como em `com_humano`. Valor diferente de `true` ou `false` não sobe o worker. | Implementada, com testes de integração e unitários. Falta atualizar a spec |
| C5 | As evals não têm conjunto mínimo de casos nem critério de aprovação, então não há como dizer que o agente está pronto. | Nesta etapa: 100% nas regras duras (não negociar, handoff, opt-out, não inventar, dados sensíveis, fato interno e política do produto), condição do go-live. Nas regras duras entra só o critério cuja falha é um problema por si só, verificado em código sempre que der; tom e forma vão para a suíte de estilo ([Evals](#evals)). O estilo é medido desde a etapa 3, mas a meta só vale na etapa 6: ≥ 90% em estilo e nas outras suítes, com pelo menos 10 casos por suíte. | Adotada |

## Etapa 5B — Usuários e convites

As pessoas deixam de entrar só por seed. O painel ganha o módulo Usuários, com os clientes (tenants), os papéis de cada um e os convites por e-mail. Antecipa o item de RBAC e gestão de usuários que estava na etapa 6.

**Testes escritos antes**

- [x] Banco: um convite pendente por cliente e e-mail, um papel administrador por cliente e nome de papel único no cliente.
- [x] Permissões com escopo: as de plataforma só valem no tenant da Thrust, e o papel administrador tem todas as do escopo do cliente.
- [x] Papéis: ninguém cria, altera ou remove papel com permissão que não possui. O papel administrador e os do sistema são protegidos.
- [x] Convite: o papel tem de ser do cliente do convite. Quem gere usuários sem ser administrador não convida ninguém como administrador. E-mail que já é de outro cliente não é revelado a quem convida.
- [x] Envio: o token nasce no worker, o banco guarda só o hash, e cada envio troca o token.
- [x] Aceite: o token vale uma vez. Convite inválido, expirado, usado ou revogado tem a mesma resposta. Dois aceites ao mesmo tempo criam um usuário só. O login funciona depois.
- [x] Gestão: o último administrador não é rebaixado nem removido, nem com dois pedidos ao mesmo tempo. Remover encerra as sessões e revoga os convites que a pessoa fez.
- [x] Isolamento: em papéis, convites e pessoas, o administrador de um cliente recebe "não encontrado" para tudo o que é de outro, e a Thrust alcança todos.
- [x] Limite de taxa das rotas públicas: a chamada além do máximo é recusada, mesmo com 20 ao mesmo tempo.
- [x] Contrato do adaptador do Resend, com `fetch` falso: o que é enviado e a classificação de cada erro.
- [x] E2E: a Thrust cria o cliente, o link do e-mail abre o cadastro, a pessoa cria a senha, entra e convida outra.

**Desenvolvimento**

- [x] Tabela Convites e `Roles.administrador` (migration `usuarios_convites`).
- [x] Permissões `usuarios.gerir` e `papeis.gerir`, de cliente, e `tenants.gerir`, de plataforma. A conta do que um papel permite fica numa função só (`permissoesEfetivas`), usada pelo ctx e por toda checagem de quem pode conceder o quê.
- [x] Módulo `usuarios` do DOMAIN: clientes, papéis, convites, envio, aceite e gestão das pessoas, com auditoria em Eventos.
- [x] Pacote `email`, com o adaptador do Resend, o simulador de desenvolvimento e o e-mail desligado. Task `enviarConvite` no worker.
- [x] Página pública `/convite`, com o token no fragmento do endereço, e as rotas `/api/convite/consultar` e `/api/convite/aceitar`, com origem conferida e limite por IP.
- [x] Módulo Usuários no painel, com as abas Pessoas, Papéis e Clientes, visíveis conforme a permissão.
- [x] Staging: domínio verificado no Resend e variáveis do e-mail no worker.
- [x] Atualizar a spec com as lacunas resolvidas nesta etapa.

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| B10 | Com os usuários criados por seed (B2), só quem tem acesso ao servidor põe alguém no painel, e a senha passa pelas mãos de outra pessoa. | Entrada por convite. Quem gere usuários informa o e-mail e o papel, e a pessoa recebe um link para concluir o cadastro e criar a própria senha. O link vale 72 horas e uma vez só. O token vai no fragmento do endereço e o banco guarda só o SHA-256 dele; quem gera é o worker, a cada envio. O usuário só passa a existir no aceite. O cadastro público continua desligado, e as rotas da biblioteca de login seguem fechadas. E-mail pelo Resend, sem rastreamento de cliques. O seed fica só para o primeiro admin. | Adotada |
| B11 | Não há papéis por cliente nem quem possa criá-los (B1). | Papéis editáveis por cliente, com as permissões marcadas uma a uma. Cada cliente nasce com o papel Administrador, que não é editável e tem todas as permissões de cliente. A Thrust cria clientes e gere qualquer um. O administrador gere só o dele. Ninguém concede, altera ou retira o que o próprio papel não permite, e o cliente nunca fica sem administrador. | Adotada |
| B12 | O schema permite a mesma pessoa em vários clientes, mas não há escolha do cliente ativo. | Um cliente por pessoa nesta fase. O convite para quem já pertence a outro não é enviado, e o aceite refaz a conferência. A restrição está só nessas duas regras, sem índice único no banco: liberar vários clientes pede a escolha do cliente ativo na sessão, sem migração. | Adotada |

Ficam para depois, com o mesmo mecanismo de token: "esqueci minha senha", vários clientes por pessoa e segundo fator no login.

## Etapa 6 — Equipe, métricas e Meta

Itens em ordem de prioridade. Cada um pode esperar pelo motivo indicado. No fim da etapa, atualizar a spec com as lacunas resolvidas nela. Antes de começar cada item, escrever os testes dele, no mesmo ciclo das etapas anteriores. Por exemplo: campos do evento e `nao_enviavel` sem `ctwa_clid` ou com mais de 7 dias na Conversions API, precedência de A11 no remarketing, isolamento entre dois tenants no RBAC.

| Item | Por que pode esperar |
| --- | --- |
| Tela no painel para corrigir o produto e a persona de um anúncio | A convenção de nomes resolve a maior parte na etapa 3E (A41). Até lá, o anúncio que ela não resolve é corrigido no banco. |
| Ações da equipe no CHAT: editar dados do lead, qualificação manual e agendar pela equipe. Marcar o resultado da visita já está feito, na aba Visitas | No começo, a equipe resolve isso conversando com o lead pelo CHAT. |
| DASH: alertas (inclusive o de lead desqualificado com visita futura), métricas, relatório de visitas, qualificações manuais (B6) | Turns, Eventos e ResultadosVisita guardam os dados. Até lá, consulta por SQL. |
| Remarketing: rotina diária, `motivoParada` (A11) e exportação | O motivo pode ser calculado a qualquer momento a partir do histórico. |
| Restante das 14 suítes de eval e calibração dos parâmetros (C5) | As regras duras já são cobertas na etapa 5. |
| Janela do histórico em blocos (cresce até 60 mensagens e volta a 40), para o prefixo ficar estável no cache | O ganho é pequeno com o preço do `gpt-6-luna`. Entra se os tokens de cache em Turns mostrarem que vale. |
| Teste de falhas completo e runbook | Os casos principais (worker caindo no meio do turno e do envio) são testados nas etapas 2 e 4. |
| Expurgo de EventosEntrada | Só tem efeito depois de 30 dias de operação. |
| Parâmetros do sistema editáveis pelo painel (A25) | Sem tela, mudar um parâmetro no banco seria SQL direto, sem teste. Até lá, os valores ficam no código e mudam por commit. |

**Lacunas resolvidas nesta etapa**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| A25 | Valores que mudam fora do código estão fixos nele. O salário mínimo muda todo ano por decreto e a qualificação precisa do valor vigente na data. O limite de mensagens por hora, a antecedência e o horizonte de visita podem variar por cliente ou por empreendimento. | Salário mínimo numa tabela global própria, `SalariosMinimos` (início de vigência, valor e fonte), com aviso no Sentry quando faltar o valor do ano. Uma `ConfiguracoesTenant` com uma linha por cliente e colunas tipadas (limite de mensagens por hora e, com mais de um cliente, os textos fixos). Antecedência e horizonte de visita como campos do produto. Os valores atuais do código viram o padrão. Sem tabela genérica de chave e valor. Lease, debounce, prazo do turno e as regras de conduta do agente ficam no código. | Adotada |
| A11 | Só `sem_resposta` e `opt_out` têm momento de gravação definido. `desqualificado`, `qualificado_sem_visita` e `visita_sem_avanco` não correspondem a mudanças de estado da conversa, e não há precedência entre motivos num campo único. | A rotina diária calcula o motivo das conversas sem mensagem do lead há 3 dias e sem visita futura. Precedência: `opt_out` (gravado na hora) > `visita_sem_avanco` > `qualificado_sem_visita` > `desqualificado` > `sem_resposta`. | A confirmar com o growth |
| B6 | O DASH aparece em itens soltos pela spec, sem uma lista de telas. | Na etapa 5, só as listas de leads qualificados e de visitas. Nesta etapa, as telas da tabela acima. | A confirmar com a equipe Thrust |

## Condições do go-live

O go-live com leads reais depende de:

- [x] Acessos de produção do grupo recebidos e testados (C2). O token do system user foi testado. Por enquanto a produção usa um token provisório, enquanto o growth testa com contas fora da BM, e volta ao do system user depois.
- [x] Ficha e critérios do produto do piloto, o Joy Lapa, carregados (etapa 3C). O Torre Bela Vista, que era o piloto, também está carregado (B9, C11), segue ativo e entra depois, quando tiver campanha.
- [x] Pendências de dados do Joy Lapa revistas ([mapa, seção 8](../mapa-ingestao-joy-lapa.md)). Condomínio, IPTU, mês da entrega e duração da visita chegaram e estão no catálogo. As que seguem abertas não bloqueiam o go-live: os ganchos por criativo e a confirmação dos códigos de persona dos anúncios (etapa 3E), as áreas, a lista do lazer, as distâncias do entorno e o aluguel tradicional.
- [x] Etapas 3D e 3E concluídas. O código das duas está na `main`. Da 3E, a configuração do worker (conta de anúncios, conjunto de dados e permissões do token) entra no deploy limpo, e a primeira leitura da conta real e o primeiro evento enviado pelo worker são conferidos com ele no ar. A atualização da spec segue em aberto nas duas.
- [x] Campanhas click-to-WhatsApp do Joy Lapa criadas pelo growth, apontando para o número de produção (C13).
- [x] Templates aprovados na Meta (C3). Sem eles, confirmação, lembrete e verificação não saem fora da janela. Na produção, o worker os lê da conta e grava na tabela Templates: conferir que os quatro aparecem como aprovados.
- [ ] Parecer de LGPD aplicado ao prompt e ao fluxo (C4). Não há parecer jurídico. As perguntas a levar estão na C4: o repasse do perfil à incorporadora e o envio do telefone do lead à Meta para públicos de anúncio (A44).
- [ ] Evals das regras duras passando com o prompt e o modelo de produção (C5). A rodada nos dois produtos confirma a A35 e a A36, que são as regras que o Joy Lapa usa.
- [x] Deploy limpo de produção no ar ([etapa 5](#etapa-5--painel-mínimo-evals-e-produção)).
- [ ] Plano do piloto aprovado (C6).

**Lacunas resolvidas no go-live**

| # | Lacuna | Resolução | Status |
| --- | --- | --- | --- |
| C4 | A spec diz que a LGPD (decisão 7) não impede o desenvolvimento. Ela impede o go-live? São dois usos de dado pessoal a avaliar. O primeiro é o repasse do perfil do lead à incorporadora, e o aviso disso ao lead muda o prompt. O segundo veio com a etapa 3E: o evento offline (A44) envia à Meta o telefone do lead, em hash, para montar públicos de anúncio. É uma finalidade diferente de atender quem escreveu, e o hash não tira o caráter pessoal do dado, porque a Meta o casa com o perfil da pessoa. O evento de mensagens não entra nessa dúvida: vai só com o identificador do clique no anúncio, sem telefone. | Tratar como condição do go-live com leads reais. O evento offline fica desligado (`META_EVENTOS_OFFLINE`) até a resposta, e o lead que pediu para não ser contatado já fica fora dos dois envios. A perguntar: se o lead precisa ser avisado ou consentir para o telefone ir à Meta, onde esse aviso entra (política de privacidade, anúncio ou conversa) e se há prazo para guardar os eventos. | Não há parecer jurídico. A levar aos founders |
| C6 | A spec não define como o piloto entra: quantos anúncios e produtos, por quanto tempo, com que acompanhamento. | 1 produto e 1 campanha por 2 semanas, com a equipe lendo todas as conversas e um critério de expansão. O produto do piloto é o Joy Lapa, que é o que tem mídia no ar. Ele tem uma campanha por persona, então o número de campanhas precisa ser revisto. | A confirmar com o growth |
| C11 | O Torre Bela Vista chegou com 10 pendências de dados ([mapa, seção 5](../mapa-ingestao-torre-bela-vista.md#5-pendências-de-dados-bloqueiam-o-go-live)). A locação por temporada (B9), a janela e a duração das visitas já foram confirmadas. Em 04/dez/2026 chegaram preço, condomínio e IPTU, sauna e mirante, distâncias, áreas comuns e vagas. Sobre a portaria 24h, a orientação é não dizer que o prédio terá. | O que chegou está no catálogo, e o Torre Bela Vista passa no gate de produto completo. O agente não afirma portaria 24h: diz que não tem a informação e que o especialista responde. A AAM aceita compor renda de até 3 pessoas. A permuta saiu do catálogo, porque nenhum material trata dela. O que falta (ganchos por criativo e forma como o ID do anúncio chega) fica em branco. Criativos cuja persona depende de uma política sem resposta rodam normalmente: a persona diz o que não afirmar (no Casal, que somar rendas facilita), e a dúvida segue para a próxima etapa. O aviso da checagem de produto completo só lembra a lacuna. | Preço recebido. Faltam ganchos e ID do anúncio |

## Riscos

| Risco | Efeito | O que fazer |
| --- | --- | --- |
| Acessos de staging do grupo não chegam antes da etapa 4 | Sem WhatsApp real | Seguir no simulador e adiantar a etapa 5. O adaptador da Meta entra quando os acessos chegarem. |
| Cada produto novo chega como roteiro próprio, como o Torre Bela Vista | A ingestão vira trabalho manual por produto, e a pressão para pôr regra de produto no prompt volta | Na Fase 1, o desenvolvimento faz a ingestão de cada produto. O cadastro de produtos com a equipe vem numa fase seguinte (C7). Regra que não cabe nos campos vira campo novo no catálogo, nunca texto no núcleo. |
| Templates não aprovados até a produção | Confirmação, lembrete e verificação não saem fora da janela | Aceitar no início do piloto: dentro da janela, o agente escreve essas mensagens. |
| Parecer de LGPD não sai (decisão 7) | O aviso de repasse à incorporadora pode mudar o prompt, e os públicos do growth ficam sem os leads do agente | O go-live com leads reais espera o parecer. O evento offline segue desligado, e os eventos de mensagens, que não levam telefone, saem normalmente. |
| O número do staging e o de produção ficam na mesma WABA | O limite de mensagens fora da janela e os templates são compartilhados, e um erro no staging pesa na conta que atende os leads | O número do staging conversa só com telefones da equipe. Nenhum anúncio aponta para o número de produção antes do go-live. |
| Uma etapa leva mais que o previsto | Atraso em cascata | Cortar primeiro itens da etapa 5, menos a produção e as evals das regras duras. |

## Chaves e acessos a pedir ao grupo

Pedir na etapa 1 um conjunto para staging (necessário na etapa 4) e outro para produção (necessário na etapa 5). Os segredos ficam nos secrets do App Platform e nunca no repositório.

| Item | Para quê |
| --- | --- |
| ID da conta do WhatsApp Business (WABA) | Templates e Conversions API (`whatsapp_business_account_id`) |
| Phone number ID do número do agente, um por ambiente: o do staging e o de produção são números diferentes, na mesma WABA | Enviar mensagens e o indicador de digitação |
| Token de acesso permanente (system user) com permissão de mensagens, de gestão da WABA e da Conversions API (`whatsapp_business_manage_events`) | Todas as chamadas à Graph API. O system user já foi criado, com acesso de administrador |
| App secret do app da Meta | Validar a assinatura `X-Hub-Signature-256` do webhook |
| Assinatura do webhook: o grupo cadastra a nossa URL de callback e o nosso verify token com o campo `messages` e inscreve o app na WABA | Receber mensagens e status |
| ID do dataset da Conversions API, ou permissão para criá-lo pela WABA | Eventos LeadSubmitted, QualifiedLead e InitiateCheckout. Os conjuntos da conta são por segmento, e o do Joy Lapa é o MCMV; falta conferir se ele pode receber eventos de WhatsApp (etapa 3E) |
| Acesso ao Events Manager do dataset, ou um `test_event_code` | Validar os eventos antes da produção |
| Quem submete os templates: nós, pela API com o token, ou o grupo | Aprovação do catálogo de templates |
| Leitura da conta de anúncios (Marketing API), com a conta atribuída ao system user | Sincronização dos anúncios (etapa 3E). Não depende mais do grupo |
| Confirmação do limite de mensagens fora da janela do portfólio, que é compartilhado com outros números | Saber se a operação cabe no limite |
| Contato técnico no grupo | Resolver problemas de acesso sem travar uma etapa |

## Estrutura do repositório

```
apps/
  web/        Next.js: painel (DASH e CHAT), API do painel e simulador
  webhook/    servidor HTTP mínimo que recebe a Meta
  worker/     Graphile Worker: tasks e crontab
packages/
  domain/     DOMAIN: serviços, GUARD, validação de envio, módulo de fila, Prisma
  agent/      runtime do agente, prompts, tools, cliente OpenAI
  channel/    interface de canal e adaptadores (simulador e WhatsApp)
  email/      adaptadores de e-mail (Resend e simulador)
  evals/      runner das evals, casos e relatório
```

O webhook é um app próprio, e não uma rota do Next.js, para o container ser pequeno e subir rápido.
