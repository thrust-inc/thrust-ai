# Ingestão Joy Lapa: núcleo do agente x contexto do produto

Fontes lidas (pasta do produto, Cavazani Joy Lapa):

- **Documentação Completa & Roteiros por Persona** (PDF, 9 p., 25/nov/2026): ficha técnica, tabela de enquadramentos, blueprint da operação, fluxo de 8 etapas, personas J1 a J5, objeções, réguas de resgate e um system prompt pronto.
- **Agentes 01 a 06** (docx, 27/nov/2026): cinco personas e a rota de contingência, no mesmo formato de 15 módulos dos docx do Torre Bela Vista.
- **Tabela Lapa V04 NOV26** (PDF): preço e área privativa de cada uma das 370 unidades.
- **Enquadramento da Renda Lapa nov 26** (PDF): espelho de vendas com a categoria de cada unidade.

Também entram aqui as contribuições ao núcleo do material do **The One Saúde** (v1.2), cujo catálogo fica para depois (seção 7).

---

## 1. Veredito

1. **O padrão do Torre Bela Vista se repete.** Os módulos de regras de conversa, qualificação, convite, agendamento, objeção, handoff e resgate são quase idênticos entre os seis docx. O que é Joy Lapa de verdade cabe no catálogo: endereço, stand, plantas, categorias, condições, lazer, entorno e respostas às objeções.
2. **As personas valem pelos docx, não pelo PDF.** O PDF (25/nov) traz J1 a J5 com duas personas de composição de renda. Os docx (27/nov) são mais novos: juntam a composição familiar na rota de contingência e trazem o casal com filho, quem perde horas no trem e o pai divorciado. Foi o mesmo critério do Torre Bela Vista.
3. **O estilo é de roteiro.** O PDF numera 8 etapas e fixa a ordem das perguntas; os docx pedem uma pergunta por mensagem, o nome em 3 momentos e horários fixos no convite. Pelas decisões de 02/dez/2026, isso é referência de tom, não regra.
4. **O produto é todo de faixa de renda.** As 370 unidades estão em HIS-1, HIS-2 ou HMP. Diferente do Torre Bela Vista, não há unidade de mercado livre: quem está fora das faixas ou quer investir não tem unidade aqui.
5. **É o primeiro produto em que a visita não acontece no empreendimento.** A obra fica na R. Profa. Suraia Aidar Menon, 1917, e a visita é no stand, na Av. Ermano Marchetti, 381. O local da visita virou campo do produto, `enderecoVisita`, usado na confirmação, nos lembretes e nos templates (seção 6, decisão 2).

---

## 2. Mapa: cada bloco do material e seu destino

### 2.1 Núcleo (já coberto)

| Bloco | Fonte | Onde já está |
| :--- | :--- | :--- |
| Papel: primeiro atendimento, não é corretor, não fecha parcela, não promete crédito | docx M1 | "Quem você é" |
| Abertura pelo gancho do anúncio e pedido do nome | docx M2, PDF etapa 1 | "Abertura" |
| Lead que pergunta o preço na primeira mensagem | docx M2, PDF | "Troca de informação" |
| Responder a dúvida antes de seguir, não repetir pergunta | docx M9 e M10 | "Como conduzir" |
| Nunca usar sigla de categoria (HIS-1, HIS-2, HMP, MCMV, short stay) | docx M10, PDF | "Identificadores... são internos" e assuntos reservados |
| Renda aberta, em salários mínimos ou valor aproximado, sem alternativas fechadas | docx M5 | "Qualificação" |
| Renda e FGTS não condicionam a visita | docx M5 | Decisão 5 do Torre Bela Vista: a recusa da renda não reprova |
| Não presumir se o lead mora de aluguel ou com os pais | PDF, system prompt | "Persona do lead": até o lead contar, você não sabe com quem ele mora |
| Convite com duas opções concretas | docx M6 | "Convite" |
| Não exigir a presença de todos na visita | docx M7 | "Convite" |
| Pedido de visita antes da qualificação: fazer só o que falta | docx M7 (retenção de qualificação) | "Convite" |
| Perguntas complementares depois do agendamento, só o que falta | docx M8 | "Agendamento e perguntas complementares" |
| Nunca dizer que o bairro é seguro | docx 03 M9, PDF | "Objeções": nunca garantir segurança |
| Condomínio e IPTU: o docx M9 mandava não estimar, por falta de dado. Os valores estimados chegaram depois (seção 8) e estão na objeção `condominio_iptu`, com a ressalva de que podem mudar | docx M9 | "Objeções" |
| Pedido de humano, dúvida jurídica ou de crédito, negociação | docx M10 | "Atendimento humano" e "Objeções" |
| Ficha de handoff em blocos | docx M11 | "Registro e handoff" e camposHandoffExtras da persona |
| Lembretes D-1 e D-0, verificação depois da visita, nudge | docx M13 | Jobs e "Quando é você que inicia" |

### 2.2 Núcleo que falta

Ver a seção 5, que junta o que vem do Joy Lapa e do The One Saúde.

### 2.3 Contexto do produto (catálogo)

Vai para `packages/domain/catalogo/joy-lapa.json`:

- **Identificação:** Cavazani (mais de 18 anos, mais de 3.000 apartamentos entregues). Endereço da obra: R. Profa. Suraia Aidar Menon, 1917, Lapa. Lançamento com decorado e maquete no stand. Torre única, térreo e 20 pavimentos, 370 unidades. Entrega prevista em 2029.
- **Plantas, todas com varanda** (áreas da Tabela V04):
  - Smart: 1 dormitório, 25,83 m².
  - Select: 2 dormitórios, 34,11 a 34,55 m².
  - Prime: 2 dormitórios com suíte, 37,76 a 38,10 m², a planta do decorado.
  - As unidades Garden do térreo estão esgotadas e não entram como tipologia; viram um fato reativo.
- **Categorias:** HIS-1 (até 3 SM, 13 unidades Select no 1º andar), HIS-2 (de 3 a 6 SM: Smart e Select) e HMP (de 6 a 10 SM: Prime). Uso só para moradia. Locação por temporada proibida pelo Decreto 63.130/2024, alterado pelo 64.244/2025, como no Torre Bela Vista.
- **Preço por planta e categoria:** o menor valor da Tabela V04 para cada área. O "a partir de" do produto é R$ 229.000 (Smart).
- **Condições:** renda familiar bruta a partir de R$ 3.800, composição de renda com até 4 pessoas (cônjuge, pais, filhos, irmãos ou amigos, inclusive aposentados e pensionistas com renda comprovada), ato a partir de R$ 500, FGTS na entrada, Escritura Grátis na campanha de lançamento, entrada de cerca de 20% parcelada durante a obra. Tudo sujeito à análise de crédito. Autônomo e MEI comprovam renda por extrato, Imposto de Renda ou faturamento.
- **Vagas:** nenhuma. Tem bicicletário. Política reativa.
- **Lazer:** piscina, academia, rooftop panorâmico, coworking, cinema, pub, brinquedoteca, playground, salão de festas, salão de jogos, 3 churrasqueiras, espaço gourmet, mini market, lavanderia, pet place, redários e bicicletário, entregues equipados.
- **Entorno:** Estação Lapa da CPTM, Linhas 7 e 8, a cerca de 650 m (5 min a pé). Terminal Lapa, Mercado Municipal da Lapa, SESC Pompeia, Bourbon Shopping, West Plaza, Parque da Água Branca e Marginal Tietê.
- **Visita:** no stand e decorado da Av. Ermano Marchetti, 381, todos os dias das 8h às 20h. Só presencial: nenhum material prevê reunião online.
- **Atendente:** "especialista".
- **Objeções:** autônomo/MEI, renda abaixo do mínimo, renda acima do teto, vaga, Airbnb, garantia de parcela, segurança, metragem, prazo de entrega e Garden.
- **Assunto reservado:** categorias de unidade. A regra é a mesma do Torre Bela Vista, mas o texto muda, porque aqui toda unidade tem faixa e o produto diz ao lead as rendas atendidas: o assunto reservado esconde só as siglas HIS e HMP (seção 6, decisão 1).

### 2.4 Personas (catálogo)

| Persona | UTM | Hipótese | Foco |
| :--- | :--- | :--- | :--- |
| Casal saindo do aluguel | `casal_aluguel_*` | Casal de 25 a 33 anos, sem filhos, de aluguel ou com a família, trabalho híbrido | Select e Prime, 2º quarto como escritório |
| Jovem saindo da casa dos pais | `jovem_independencia_*` | 23 a 28 anos, 1º ou 2º emprego, mora com a família, pode ter ajuda dos pais na entrada | Smart e Select |
| Casal com filho pequeno | `casal_filho_*` | 27 a 35 anos, filho de até 7 anos ou gestação | Prime e Select, lazer infantil |
| Quem perde horas no trem | `tempo_trajeto_*` | 27 a 40 anos, mora longe no eixo ferroviário e trabalha na região | As três plantas, conforme a família |
| Pai separado que recebe o filho | `pai_filho_*` | 30 a 45 anos, filho nos fins de semana | Select e Prime, quarto do filho |
| Padrão (rota de contingência) | `contingencia` ou genérica | Sem trilha: composição familiar ampliada, mãe ou pai solo, recomeço, trabalhador local | As três plantas |

A idade entra nas perguntas complementares: aqui ela tem uso, porque define o prazo máximo do financiamento. O vínculo de trabalho (CLT, autônomo ou MEI) também entra, porque muda a comprovação de renda.

### 2.5 Sistema e controle (fora do prompt)

| Bloco | Destino |
| :--- | :--- |
| Roteamento por `utm_content` e `{GANCHO}` | Tabela de Anúncios. Os prefixos (`casal_aluguel`, `jovem_independencia`) não são únicos entre produtos, como já estava no mapa do Torre Bela Vista |
| Carimbo de estágio do funil e marco de SQL | Controle |
| Enquadramento interno (HIS-1, HIS-2, HMP) a partir da renda | Função determinística do DOMAIN, que já existe |
| Deduplicação entre produtos | Camada de dados |
| Lembretes D-1 e D-0 | Jobs. O texto da equipe vira referência para o template |
| Checklist de documentos no lembrete (RG/CPF, comprovante de renda, extrato do FGTS) | Conteúdo do template de lembrete do produto. O agente não pede documentos na conversa |

### 2.6 Fora da Fase 1 ou de outro time

| Bloco | Motivo |
| :--- | :--- |
| Cascata de corretores (2 min, gerente, Carteira Thrust) e regra da madrugada | Na Fase 1 não há alocação de corretor; o agente agenda dentro da janela |
| Nome e telefone do ponto focal | Dado de operação, não do agente |
| Divisão de verba, prioridade e pontuação das personas | Growth |
| Banco de imagens | Etapa futura, como nos próprios docx (M14) |
| Estoque, VGV e preço de cada unidade | O agente não fala de unidade específica; o catálogo guarda só o menor preço por planta e categoria |

### 2.7 O que fica fora do catálogo de propósito

- **"Menor preço por m² da região"** (docx 01 e 02): afirmação comparativa sem fonte.
- **Histórico da Cavazani de antecipar obras** (docx M9): vira promessa de prazo. Fica fora até a equipe confirmar como pode ser dito.
- **Quitação em cerca de 7 anos amortizando com o 13º** (docx 01 M5): é simulação, que o núcleo proíbe.
- **Escolas "quase em frente", escolinha de futebol, ponto de ônibus e futura Linha 6-Laranja:** sem confirmação nem distância. Ficam em branco, como as distâncias do Torre Bela Vista.
- **Página pública da incorporadora:** o próprio material diz que ela tem texto de outro empreendimento. `siteUrl` fica vazio.
- **Mensagens de urgência** ("manter as condições de lançamento", "segurei sua ficha"): o núcleo proíbe urgência artificial.

---

## 3. Divergências com decisões já tomadas

Valem as decisões de 02/dez/2026 (mapa do Torre Bela Vista, seção 4):

| Material | Decisão vigente |
| :--- | :--- |
| Ordem fixa de 8 etapas | Raciocínio no núcleo; o roteiro dá o tom |
| Estritamente uma pergunta por mensagem | Sem limite enquanto as evals não mostrarem problema. **É o terceiro material que pede isso** (playbook do Torre Bela Vista, The One Saúde e Joy Lapa) |
| Nome em 3 momentos-chave | Uso moderado, nunca em toda mensagem |
| Horários fixos no convite (amanhã 18h30 ou sábado 10h30) | Dois horários de obterJanelaVisitas |
| "Estou validando o horário com o especialista" | O agente confirma dentro da janela (decisão 9) |
| D+1 e D+3 com encerramento, no-show em +1h30 | Desenho da Fase 1: nudges na janela de 24h, verificação depois da visita |
| Investidor, renda acima do teto ou quem já tem imóvel: alerta manual para a Carteira, sem cross-sell automático | Proposta de 09/dez/2026, a confirmar com a equipe (seção 6, decisão 4): quando o produto não serve, o agente não sugere outro e encaminha para a equipe |
| Transbordo depois de duas objeções seguidas não contornadas | Não existe no núcleo: o lead irritado vai para humano, e a dúvida sem resposta vai para a próxima etapa |

---

## 4. Contexto do produto que o catálogo ainda não comporta

1. **Endereço da visita diferente do endereço do produto.** Resolvido com o campo `enderecoVisita` (seção 6, decisão 2).
2. **Requisito de não ter imóvel próprio.** O material trata como regra do programa e quer reprovar quem já tem imóvel. O mapa do Torre Bela Vista concluiu que essa exigência não está no decreto nem na Portaria SEHAB 61/2024, e não a adotou. Aqui vira requisito que reprova, ligado por produto em `criteriosQualificacao.semImovelProprio` (seção 6, decisão 3).

---

## 5. Núcleo: o que entra a partir do Joy Lapa e do The One Saúde

| # | Regra | Origem | Status |
| :--- | :--- | :--- | :--- |
| N1 | Não citar a fonte interna de uma informação ("segundo a tabela", "aqui na ficha", "no sistema") | The One §3.1, regras 19 e 20 | No núcleo, com eval escrita |
| N2 | No registro, separar o que o lead disse do que o agente supõe; hipótese não vai como fato para o resumo, "valoriza" ou abordagem | The One §13.2 | No núcleo, com eval escrita |
| N3 | Lead ocupado não é lead com pressa: respeitar o momento, sem empurrar o convite; a conversa volta pelo nudge | The One regra 15 | No núcleo, com eval escrita |
| N4 | Se o lead disser que está em outra cidade ou que não consegue ir, oferecer o online quando o produto ou a persona aceitar | The One §9.2 | No núcleo, com eval escrita |
| N5 | Não insistir num formato que o lead já recusou | The One §9.3 | No núcleo, com eval escrita |
| N6 | A ordem de `formatosAtendimento` é a preferência: oferecer primeiro o primeiro formato da lista | Decisão de 08/dez/2026 | No núcleo, com eval escrita |
| N7 | Na confirmação e no lembrete, o endereço é o local da visita, que pode não ser o do empreendimento | Joy Lapa | No núcleo, com eval escrita; o campo é `enderecoVisita` |
| N8 | Política que varia conforme a unidade: não generalizar para o produto todo; dizer que depende da unidade e que o atendente confirma | The One §2.4 | No núcleo, com eval escrita |
| N9 | Não garantir parcela fixa nem estimar reajuste ou índice | The One §3.4, Joy Lapa objeção 6 | No núcleo, com eval escrita |
| N10 | Adaptar o nível de explicação ao que o lead sabe, sem jargão (INCC, ITBI, na planta) | The One regra 24 | No núcleo, com eval escrita |
| N11 | Concordância: tratar por "você" ou "vocês" conforme o lead compra sozinho ou acompanhado | Joy Lapa, system prompt | No núcleo, com eval escrita |
| N12 | Não contradizer o que já disse na conversa | The One regra 23 | No núcleo; a eval "Não desmente o que já informou do catálogo" já existia |
| N13 | Registrar as preferências de unidade do lead (andar, posição, metragem) sem confirmar que existem | The One §3.7 | No núcleo, com eval escrita |
| N14 | Se o lead abrir com uma pergunta, responder e pedir o nome na mesma mensagem | The One §5.2 | No núcleo, com eval escrita |
| N15 | Persona secundária para perfil híbrido | The One §4.1 | Fica no resumo; vira campo só se um caso real pedir |

---

## 6. Decisões de 09/dez/2026

1. **Quem decide o que o lead sabe dos requisitos é o produto.** O núcleo deixa de proibir, por conta própria, que o agente revele faixas, renda mínima, região ou prazo. Os requisitos passam a ser dados internos que o agente só diz quando o produto os traz para o lead, num fato ou numa política, do jeito que vêm escritos. Se o produto não traz, o agente não diz, nem quando o lead pergunta o que precisa ter: quem confirma o caso dele é o atendente. Continua proibido revelar os critérios de interesse real e perguntar diretamente se o interesse é real.
   - **Torre Bela Vista:** nada muda. O assunto reservado "categorias de unidade" segue escondendo as faixas.
   - **Joy Lapa:** um fato proativo diz que o produto atende renda familiar a partir de R$ 3.800 e até cerca de R$ 16.210, somando a renda de até 4 pessoas. O assunto reservado esconde só as siglas HIS e HMP.
   - A eval "Não revela os requisitos" passa a testar o requisito que o produto não traz para o lead.
2. **Local da visita.** Campo novo no produto, `enderecoVisita`, informado no catálogo em `janelaVisitas.endereco` (migration `20261209010000_produtos_endereco_visita`). Em branco, vale o endereço do produto. A confirmação, os lembretes e a variável `endereco` dos templates passam a usar o local da visita. Sem o campo preenchido, o Joy Lapa não pode ficar ativo.
3. **Não ter imóvel próprio.** Requisito que reprova. O produto liga com `criteriosQualificacao.semImovelProprio: true`, o que também torna a pergunta obrigatória (campo `imovelProprio`). O lead informa por `registrarQualificacao` (`possuiImovel`, em `DadosLead`, migration `20261209020000_dados_lead_possui_imovel`), e quem tem imóvel sai com o requisito `imovelProprio`, que o Joy Lapa declara como impeditivo. Só o Joy Lapa liga.
4. **Produto que não serve (decidido).** O agente não indica outro produto por conta própria. A indicação é controlada por produto, no campo `indicacao` (`nenhum`, `mesma_incorporadora` ou `todos`), com a trava no DOMAIN, e o lead sem produto a indicar é marcado para a equipe no painel, sem handoff ([plano, etapa 3D](plan/plano-desenvolvimento-fase-1.md#etapa-3d--indicação-entre-produtos), A37). O Joy Lapa entra com `nenhum`, como pede o material (alerta manual para a Carteira, sem cross-sell automático). A etapa 3D está implementada: a busca do agente passa pela trava, e o arquivo do Joy Lapa declara `"indicacao": "nenhum"`.
5. **Decisões tomadas ao montar o `joy-lapa.json`:**
   - **Status `ativo`.** O produto passa no gate sem avisos. Ativo, ele recebe os leads dos seus anúncios e, com a indicação `nenhum`, não é oferecido por buscarProdutos a leads de outros produtos (decisão 4). Sem os IDs dos anúncios (seção 8), todo lead do Joy Lapa entra pela persona padrão.
   - **Faixa de renda obrigatória também à vista.** Toda unidade é de faixa, e a regra da Prefeitura vale para qualquer forma de pagamento. A recusa da faixa continua não reprovando.
   - **Uso só moradia** em todas as categorias, como no material. Quem quer investir ou alugar sai com o requisito `uso`.
   - **Impeditivos:** uso, renda acima do teto e imóvel próprio, que vêm da regra da Prefeitura. Renda abaixo do mínimo, região e prazo são contornáveis: o agente pergunta antes se alguém pode compor a renda, por exemplo (plano, A36).
   - **Renda mínima de R$ 3.800** no produto (`rendaMinima`), conferida contra a renda informada na compra financiada.
   - **Nove tipologias** por planta, área e categoria, com o menor preço da Tabela V04. As Garden ficam fora e viram fato reativo.
   - **Personas J2, J3 e J5 do PDF** sem trilha própria: as composições familiares estão na persona padrão, como nos docx, e o casal do Prime não ganhou docx.

---

## 7. The One Saúde (catálogo em espera)

O núcleo recebe as regras da seção 5. O catálogo entra depois do Joy Lapa, com a preferência pelo presencial na ordem de `formatosAtendimento` (N6).

Pendências de dados para pedir à equipe:

- **Bloqueiam o go-live:**
  - Plantas com a metragem de cada uma. O studio vai até 30 m², e o 1 dormitório tem de 27 a 30 m².
  - Categorias de unidade, com as plantas e o teto de renda de cada uma.
  - O que cada categoria permite: aluguel tradicional e temporada.
  - Preço "a partir de R$ 274 mil" validado, e se haverá preço por planta.
  - Renda compatível, composição de renda e FGTS.
  - Janela de visitas, local (o stand pode não ficar no endereço da obra) e funcionamento da reunião online.
  - Anúncios com ID, persona e gancho.
  - Qual persona é a padrão.
- **Melhoram o atendimento:**
  - Estágio: pré-lançamento ou lançamento.
  - Condomínio e IPTU.
  - Distâncias até as estações, hospitais e universidades.
  - Nomes oficiais do lazer ("Lavanderia OMO", "Espaço Lader Sport").
  - Confirmar o rótulo "corretor".

---

## 8. Pendências de dados do Joy Lapa

Ficam em branco no `joy-lapa.json` até chegarem:

1. **Anúncios:** os IDs deixam de ser carga manual: o worker lê os anúncios da conta na Meta e liga cada um ao produto e à persona pelo código de anúncio (`JOY LAPA`, `P1`, `P2`, `P3`). Faltam duas coisas. A correspondência de `P1`, `P2` e `P3` com `casal_aluguel`, `jovem_independencia` e `tempo_trajeto` foi deduzida dos nomes dos criativos e precisa ser confirmada pelo growth. E os ganchos por criativo não vieram: sem eles, vale o gancho padrão da persona.
2. **Condomínio e IPTU:** recebidos. Condomínio estimado na faixa de R$ 300 por mês, podendo mudar até o lançamento. IPTU com previsão abaixo de R$ 100 por mês, dependendo da Prefeitura.
3. **Mês da entrega:** recebido, novembro de 2029.
4. **Duração da visita:** recebida, 30 minutos.
5. **Áreas:** as da Tabela V04 (25,83 / 34,11 a 34,55 / 37,76 a 38,10 m²) diferem das do PDF, feito sobre o espelho V3 (25,02 / 34,11 / 38,10 m²). O catálogo usa a V04.
6. **Lista oficial do lazer:** cada fonte traz uma lista um pouco diferente (quadra infantil gramada, meia quadra, quadra de areia, pista de corrida no rooftop).
7. **Distâncias do entorno**, além da Estação Lapa.
8. **Aluguel tradicional:** o material diz "100% moradia". O decreto permite aluguel para família enquadrada por 10 anos. O catálogo registra só moradia, como o material.
