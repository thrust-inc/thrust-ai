# Ingestão Joy Lapa: núcleo do agente x contexto do produto

Fontes lidas (pasta do produto, Cavazani Joy Lapa):

- **Documentação Completa & Roteiros por Persona** (PDF, 9 p., 25/nov/2026): ficha técnica, tabela de enquadramentos, blueprint da operação, fluxo de 8 etapas, personas J1 a J5, objeções, réguas de resgate e um system prompt pronto.
- **Agentes 01 a 06** (docx, 27/nov/2026): cinco personas e a rota de contingência, no mesmo formato de 15 módulos dos docx do Torre Bela Vista.
- **Tabela Lapa V04 NOV26** (PDF): preço e área privativa de cada uma das 370 unidades.
- **Enquadramento da Renda Lapa nov 26** (PDF): espelho de vendas com a categoria de cada unidade.

---

## 1. Veredito

1. **O padrão do Torre Bela Vista se repete.** Os módulos de regras de conversa, qualificação, convite, agendamento, objeção, handoff e resgate são quase idênticos entre os seis docx. O que é Joy Lapa de verdade cabe no catálogo: endereço, stand, plantas, categorias, condições, lazer, entorno e respostas às objeções.
2. **As personas valem pelos docx, não pelo PDF.** O PDF (25/nov) traz J1 a J5 com duas personas de composição de renda. Os docx (27/nov) são mais novos: juntam a composição familiar na rota de contingência e trazem o casal com filho, quem perde horas no trem e o pai divorciado. Foi o mesmo critério do Torre Bela Vista.
3. **O estilo é de roteiro.** O PDF numera 8 etapas e fixa a ordem das perguntas; os docx pedem uma pergunta por mensagem, o nome em 3 momentos e horários fixos no convite. Pelas decisões de 02/dez/2026, isso é referência de tom, não regra.
4. **O produto é todo de faixa de renda.** As 370 unidades estão em HIS-1, HIS-2 ou HMP. Diferente do Torre Bela Vista, não há unidade de mercado livre: quem está fora das faixas ou quer investir não tem unidade aqui.
5. **É o primeiro produto em que a visita não acontece no empreendimento.** A obra fica na R. Profa. Suraia Aidar Menon, 1917, e a visita é no stand, na Av. Ermano Marchetti, 381. O local da visita virou campo do produto, `enderecoVisita`, usado na confirmação, nos lembretes e nos templates (seção 6, decisão 2).

---

## 2. Mapa: cada bloco do material e seu destino

### 2.1 a 2.4 Núcleo, produto e personas

- **Núcleo:** os módulos de conduta dos docx (papel, abertura, renda aberta, convite, perguntas complementares, objeções, handoff e lembretes) já estavam cobertos pelo [nucleo.md](../packages/agent/prompts/nucleo.md). O que faltava está na seção 5.
- **Produto e personas:** estão no [joy-lapa.json](../packages/domain/catalogo/joy-lapa.json), com as áreas e os preços da Tabela V04 e as personas dos docx. A idade e o vínculo de trabalho entram nas perguntas complementares, porque aqui definem o prazo do financiamento e a comprovação de renda.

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
| Estritamente uma pergunta por mensagem | Sem limite enquanto as evals não mostrarem problema. |
| Nome em 3 momentos-chave | Uso moderado, nunca em toda mensagem |
| Horários fixos no convite (amanhã 18h30 ou sábado 10h30) | Dois horários de obterJanelaVisitas |
| "Estou validando o horário com o especialista" | O agente confirma dentro da janela (decisão 9) |
| D+1 e D+3 com encerramento, no-show em +1h30 | Desenho da Fase 1: nudges na janela de 24h, verificação depois da visita |
| Investidor, renda acima do teto ou quem já tem imóvel: alerta manual para a Carteira, sem cross-sell automático | Proposta de 09/dez/2026, a confirmar com a equipe (seção 6, decisão 4): quando o produto não serve, o agente não sugere outro e encaminha para a equipe |
| Transbordo depois de duas objeções seguidas não contornadas | Não existe no núcleo: o lead irritado vai para humano, e a dúvida sem resposta vai para a próxima etapa |

---

## 4. Contexto do produto que o catálogo ainda não comporta

Os dois casos foram resolvidos na seção 6: o local da visita diferente do endereço do produto (decisão 2) e o requisito de não ter imóvel próprio, que o mapa do Torre Bela Vista não achou no decreto nem na Portaria SEHAB 61/2024 (decisão 3).

---

## 5. Núcleo: o que entrou nesta etapa

N1 a N14 estão no núcleo, cada uma com eval. A N15 fica no resumo, e vira campo só se um caso real pedir.

| # | Regra |
| :--- | :--- |
| N1 | Não citar a fonte interna de uma informação ("segundo a tabela", "aqui na ficha", "no sistema") |
| N2 | No registro, separar o que o lead disse do que o agente supõe; hipótese não vai como fato para o resumo, "valoriza" ou abordagem |
| N3 | Lead ocupado não é lead com pressa: respeitar o momento, sem empurrar o convite; a conversa volta pelo nudge |
| N4 | Se o lead disser que está em outra cidade ou que não consegue ir, oferecer o online quando o produto ou a persona aceitar |
| N5 | Não insistir num formato que o lead já recusou |
| N6 | A ordem de `formatosAtendimento` é a preferência: oferecer primeiro o primeiro formato da lista |
| N7 | Na confirmação e no lembrete, o endereço é o local da visita, que pode não ser o do empreendimento |
| N8 | Política que varia conforme a unidade: não generalizar para o produto todo; dizer que depende da unidade e que o atendente confirma |
| N9 | Não garantir parcela fixa nem estimar reajuste ou índice |
| N10 | Adaptar o nível de explicação ao que o lead sabe, sem jargão (INCC, ITBI, na planta) |
| N11 | Concordância: tratar por "você" ou "vocês" conforme o lead compra sozinho ou acompanhado |
| N12 | Não contradizer o que já disse na conversa |
| N13 | Registrar as preferências de unidade do lead (andar, posição, metragem) sem confirmar que existem |
| N14 | Se o lead abrir com uma pergunta, responder e pedir o nome na mesma mensagem |
| N15 | Persona secundária para perfil híbrido |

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

## 7. Decisões de 21/dez/2026: o Joy Lapa no modelo de atendimento MCMV

O atendimento do Joy Lapa passa a ser conduzido pelo modelo MCMV ([plano dos modelos de atendimento](plan/modelos-de-atendimento.md)). No `joy-lapa.json`, isso mudou:

- **Modelo de atendimento.** `modeloAtendimento: "mcmv"`.
- **Nome do programa.** "MCMV" e "Minha Casa Minha Vida" saíram dos termos reservados. As siglas das faixas (HIS, HMP) continuam reservadas. O fato `renda_atendida` deu lugar ao fato `programa`, que diz que o Joy Lapa é pelo Minha Casa, Minha Vida e que dá para somar a renda de até 4 pessoas. As decisões 1 e 3 da seção 6 deixam de valer para o Joy Lapa: a agente não informa renda mínima nem teto, e quem tem imóvel próprio vai para o especialista.
- **Renda.** A renda mínima de R$ 3.800 saiu. As faixas são as do quiz, em reais, e só a de acima de R$ 9.000 é marcada como a que leva ao especialista. Não há faixa "prefiro não informar": a recusa é conduzida pelo modelo.
- **Objeções retiradas.** `renda_acima_do_teto` e `imovel_proprio` diziam ao lead que ele não se encaixava. Nos dois casos, a conversa agora vai para o especialista.
- **Dúvidas frequentes.** Três objeções marcadas para o convite: `entrada` (Valor da entrada, que substitui a objeção `parcela`), `fgts` (Usar o FGTS) e `parcela_obra` (Parcela na obra), com o texto aprovado no plano.
- **Papéis.** Quem atende na visita é o corretor (`rotuloAtendente`), e os textos que citavam o especialista na visita foram ajustados. O especialista é o atendente da equipe, na conversa.
- **Pontos de referência.** Entraram os sete locais do plano, com o endereço.

- **Entrada (decisão de 22/dez/2026).** O percentual de "cerca de 20%" saiu do fato `condicoes_lancamento` e da objeção `prazo_entrega`. O que se diz é que o banco financia até 80% do valor e que o FGTS e o subsídio, para quem tem direito, podem diminuir bastante a entrada.

Os critérios de qualificação e a pergunta do portão saíram do arquivo: o formato do catálogo não os aceita mais. As personas continuam, como dado do anúncio, sem efeito no atendimento.

---

### Formulário do quiz (22/dez/2026)

O catálogo ganhou `formularios`, com o quiz do Joy Lapa: as duas mensagens prontas (pré-aprovado e não aprovado, esta marcada como a que leva ao especialista) e o que cada trecho responde. Moradia, quem compra e renda viram respostas dos objetivos do MCMV, nos valores da definição e nos códigos das faixas de renda do produto. O tipo de trabalho fica como anotação e aparece no resumo da visita para o corretor.

## 8. Pendências de dados do Joy Lapa

Os itens 2 a 4 chegaram. Os outros ficam em branco no `joy-lapa.json` até chegarem:

1. **Anúncios:** os IDs deixam de ser carga manual: o worker lê os anúncios da conta na Meta e liga cada um ao produto e à persona pelo código de anúncio (`JOY LAPA`, `P1`, `P2`, `P3`). Faltam duas coisas. A correspondência de `P1`, `P2` e `P3` com `casal_aluguel`, `jovem_independencia` e `tempo_trajeto` foi deduzida dos nomes dos criativos e precisa ser confirmada pelo growth. E os ganchos por criativo não vieram: sem eles, vale o gancho padrão da persona.
2. **Condomínio e IPTU:** recebidos e no catálogo.
3. **Mês da entrega:** recebido e no catálogo.
4. **Duração da visita:** recebida e no catálogo.
5. **Áreas:** as da Tabela V04 (25,83 / 34,11 a 34,55 / 37,76 a 38,10 m²) diferem das do PDF, feito sobre o espelho V3 (25,02 / 34,11 / 38,10 m²). O catálogo usa a V04.
6. **Lista oficial do lazer:** cada fonte traz uma lista um pouco diferente (quadra infantil gramada, meia quadra, quadra de areia, pista de corrida no rooftop).
7. **Distâncias do entorno**, além da Estação Lapa.
8. **Aluguel tradicional:** o material diz "100% moradia". O decreto permite aluguel para família enquadrada por 10 anos. O catálogo registra só moradia, como o material.
