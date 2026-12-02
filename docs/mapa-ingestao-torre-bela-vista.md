# Ingestão Torre Bela Vista: núcleo do agente x contexto do produto

Fontes lidas:

- **Playbook Operacional e System Prompts v2.1** (md): roteiro rígido, 4 funis mais rota de contingência, blueprint da operação.
- **Roteiros Finalizados e Arquitetura de Funil** (PDF, 7 p.): versão "para alinhamento" com a AAM. Mesmos funis, com ordem e contagem de mensagens diferentes do playbook.
- **Personas** (PDF, 2 p.): 7 personas com notas de priorização.
- **Agentes 01 a 04** (docx na pasta Agentes, editados em 26/nov/2026): mesmos públicos, escritos como "linha de raciocínio, não sequência obrigatória", com regras de conversa, objeções, handoff, resgate e checklist.

---

## 1. Veredito

1. **A maior parte do material não é do produto.** Nos quatro docx, os módulos de regras de conversa (M10), qualificação (M5), convite, agendamento e qualificação complementar (M6 a M8), método de objeção (M9), estrutura de handoff (M11) e resgate (M13) são praticamente idênticos entre as personas. Isso é núcleo.
2. **O que é Torre Bela Vista de verdade cabe em uma página:** endereço, plantas, lazer, distâncias, categorias de unidade, janela de visitas, respostas aprovadas às objeções e pendências.
3. **Persona é uma terceira camada, que pertence ao produto.** Muda por campanha, então não é núcleo. Personas com o mesmo nome podem se repetir entre produtos, mas cada uma é um registro próprio (decisão de 02/dez/2026, sem cadastro global nem arquétipo).
4. **Os materiais seguem dois estilos incompatíveis.** Playbook e roteiros numeram mensagens ("CTA na 5ª mensagem"); os docx pedem raciocínio guiado por sinais. Para um agente único, só o segundo escala: o núcleo não comporta um script por produto, e contar mensagens não é algo que o modelo faça de forma confiável. Os scripts viram exemplos de tom dentro da persona.

---

## 2. As três camadas

| Camada | O que responde | Onde mora | Quando muda |
| :--- | :--- | :--- | :--- |
| **Núcleo** | Como o agente pensa e se comporta | System prompt fixo + schema das tools | Raramente, sempre com eval |
| **Produto** | O que é verdade sobre o empreendimento | Banco (Produto, Tipologia, políticas, fatos, objeções), via tool | A cada tabela, convenção ou validação com a incorporadora |
| **Persona e anúncio** | Quem o lead provavelmente é, o que ele viu e como abordá-lo | Banco, ligado ao Produto e resolvido pelo anúncio de origem, via tool | A cada campanha ou criativo |

**Persona fica no Produto, não na Tipologia.** Toda persona trabalha mais de uma planta (o Investidor foca no studio mas "sempre cita o 2 dormitórios"; o Casal abre pelo 2 dormitórios e oferece o studio a quem está sozinho). Quem define a persona é o criativo, e a ligação com a tipologia é só uma preferência (`tipologiasFoco`, `categoriasElegiveis`).

**Por que não há cadastro global de persona:** os materiais do Joy Lapa, Lagú, SWA Horizon e The One Saúde mostram personas de mesmo nome com regras opostas (Airbnb a validar no TBV, liberado no The One, proibido no Joy Lapa; composição de renda vetada no discurso do TBV e argumento central no Joy Lapa), além de muitas personas que só existem num produto. Com herança, a sobrescrita por produto cobriria quase todos os campos.

**Divisão entre persona e produto:** o que é verdade do produto (locação por temporada, composição de renda, permuta, vagas, usos e faixas de renda) fica num bloco `politicas` do Produto. A persona carrega o que pode repetir à vontade (tom, gancho, perguntas, argumentos, armadilhas), referências ao produto (`tipologiasFoco`, `categoriasElegiveis`) e `instrucoesPorPolitica`, que dizem como agir diante de cada política. Assim, quando a AAM validar a convenção, a mudança acontece em um lugar só e vale para o Investidor e o Viajante ao mesmo tempo.

---

## 3. Mapa: cada bloco do material e seu destino

### 3.1 Núcleo (system prompt e schema das tools)

| Bloco | Fonte | Como entra no núcleo |
| :--- | :--- | :--- |
| Regras de condução: responder primeiro, não repetir pergunta, não forçar a narrativa, entender a objeção antes de rebater, sem urgência artificial, transparência sobre ser assistente virtual | docx M10, playbook (regras globais) | Texto do prompt, sem menção ao produto |
| Abertura retomando o anúncio e pedindo o nome | playbook regra 2, docx M2 | Comportamento no núcleo; o gancho vem da tool |
| Gatilho de preço direto | playbook regra 7, roteiros diretriz 1 | Comportamento no núcleo; o valor "a partir de" vem do produto |
| "Nunca fechar portas de planta" | playbook regra 3 | Generalizado: ao focar numa tipologia, mencionar as outras do mesmo produto |
| Linguagem limpa (sem R2V, HIS-2, HMP, short stay, yield) | playbook T2 e seção 2A | Regra genérica "nunca expor código interno"; o rótulo para o cliente de cada categoria vem do produto |
| Vaga só se o lead perguntar | playbook regra 9 | Regra genérica de fato com `exposicao: reativo`; a vaga é só um fato marcado assim |
| Convite por sinais, com duas opções concretas | docx M6, playbook | Texto do prompt |
| Perguntas complementares depois do aceite, uma por vez, só o que falta, parando se o lead esfriar | docx M8, playbook | Método no núcleo; a lista e a ordem vêm da persona |
| Compliance: rentabilidade, diária, ocupação, valorização, crédito, segurança garantida, condomínio e IPTU sem dado | playbook 2B, docx M9, roteiros diretriz 5 | Texto do prompt (vale para qualquer produto) |
| Não presumir compra conjunta | docx 02 | Núcleo |
| "Nunca dizer que somar rendas facilita" | playbook funil 2 | **Não é núcleo.** Vira `politicas.composicaoRenda` do produto; no Joy Lapa a soma de até 4 rendas é argumento aprovado |
| Estrutura da ficha de handoff (identificação, perfil e motivação, qualificação, conversão, contexto humano) | docx M11 | Schema da tool de registro; campos extras por persona |
| Método de objeção (descobrir o que preocupa antes de responder) | docx M9 | Núcleo; as respostas aprovadas vêm do produto |

### 3.2 Contexto do produto (tool)

Políticas (locação por temporada, composição de renda, permuta, vagas, usos permitidos), endereço, status "pronto", escopo residencial (lojas do térreo fora da venda), tipologias (25,02 m² e 43,26 m² com opção de retirar um quarto), categorias de unidade com teto de renda, usos permitidos e rótulo, lazer e serviços, pontos de referência com distância, janela de visitas e formatos, preço "a partir de", mobília (memorial + pacotes), unidade de 46 m² dos vídeos, respostas aprovadas às 9 objeções, restrições (portaria 24h, Airbnb antes da convenção, sauna e mirante) e pendências.

Cada fato leva dois atributos que resolvem metade das divergências abaixo:

- `status`: `validado` ou `a_validar`. O agente só afirma o que está validado.
- `exposicao`: `proativo` (pode oferecer), `reativo` (só se perguntarem) ou `interno` (nunca fala).

### 3.3 Persona e anúncio (tool)

- **Persona:** tom, emojis, hipótese sobre o lead, o que descobrir antes do convite, regra de renda, formatos de atendimento, perguntas complementares, campos extras do handoff, armadilhas e exemplos de fala.
- **Anúncio:** `criativoId`, persona, gancho. Os docx (M12) pedem também o texto do anúncio e o CTA usado, para o agente não repetir o que o lead já viu.

### 3.4 Sistema e Controle (fora do prompt)

| Bloco | Destino |
| :--- | :--- |
| Roteamento do anúncio para produto e persona | Tabela de Anúncios, chaveada pelo ID do anúncio ou da campanha; o agente recebe produto e persona prontos. O parser pelo último `_c` do `utm_content` não basta, porque outros produtos terão prefixos iguais (`casal`, `jovem`) |
| Carimbo de estágio do funil e motivo de perda | Controle, a partir das chamadas de tool |
| Enquadramento provável (HIS-2, HMP, mercado livre) | Função determinística sobre faixa de renda + uso pretendido + categorias do produto. O modelo coleta, o sistema calcula |
| Deduplicação de lead entre produtos | Camada de dados (o lead é da Thrust) |
| Lembretes D-1 e D-0, pergunta pós-visita, nudges | Jobs |
| "CTA na 5ª mensagem" | Se quiserem como meta, vira métrica de eval, não regra de prompt |

### 3.5 Fora da Fase 1 ou de outro time

| Bloco | Motivo |
| :--- | :--- |
| Divisão de verba, CPL alvo, teto de custo por SQL, mínimo de 30 leads por persona | Growth e tráfego. No máximo vira metadado da campanha, se quiserem custo por SQL no DASH |
| Cascata de corretores (2 min por corretor, 4 min gerente, fallback), regra da madrugada até 9h | Na Fase 1 não há agenda nem alocação de corretor |
| Carteira de Conversão com redirecionamento manual | Na Fase 1 o próprio agente sugere outros produtos; o alerta manual pode ser só um marcador |
| Lembrete com o nome do especialista | A Fase 1 não tem esse dado |
| Banco de imagens | Os próprios docx (M14) tratam como etapa futura |

---

## 4. Divergências que precisam de decisão

Cada item traz minha recomendação, mas a decisão é sua ou da equipe.

**1. Script ou linha de raciocínio.** O playbook v2.1 numera mensagens; os docx de 26/nov dizem o contrário.
*Recomendação:* raciocínio no núcleo, scripts como exemplos de tom na persona. Vale confirmar com a equipe qual material é o vigente, porque não dá para saber a data do playbook.

**2. Momento do convite.** Playbook: 5ª mensagem. Roteiros: 6ª no Servidor e "entre a 4ª e a 5ª" nas diretrizes. Docx: quando houver sinais, com a 5ª ou 6ª como referência.
*Recomendação:* sinais no núcleo, mais um teto por persona (`limitePerguntasAntesDoConvite`, hoje 4), medido em eval.

**3. Uso do nome.** Playbook: em todas as mensagens. Roteiros: em 3 pontos (após a apresentação, no convite, na confirmação). Docx 01 sugere uma abertura que nem pede o nome; docx 02 a 04 tornam o nome obrigatório no primeiro contato.
*Recomendação:* pedir na primeira mensagem quando não houver no contexto e usar nos 3 pontos dos roteiros. Nome em toda mensagem soa robótico.

**4. Uma pergunta por mensagem.** O playbook é estrito, mas os próprios roteiros quebram a regra: Casal ("FGTS ou entrada? E em qual região trabalham?"), Viajante etapa 2 do playbook ("de qual cidade e com que frequência?"), lead direto do Servidor (nome + órgão). Os docx admitem perguntas complementares juntas.
*Recomendação:* estrito, com uma única exceção: responder a pergunta do lead e pedir o nome na mesma mensagem.

**5. Renda e definição de lead qualificado.** Este é o ponto mais importante.
- Playbook: SQL exige (1) resposta à triagem, (2) renda ou forma de pagamento compatível e (3) janela aceita.
- Docx: renda nunca é condição para agendar; Investidor e Viajante só perguntam renda se a compra for financiada.
- Seu desenho: lead qualificado é o requisito mínimo para atendimento humano.

A pergunta que fica: **quem responde "prefiro não informar" e vai financiar pode agendar?** No Torre Bela Vista existe estoque para todas as faixas (até 6 SM, até 10 SM e mercado livre), então "renda compatível" quase nunca reprova ninguém. O critério serve mais para saber qual tabela o especialista leva. Uma saída é qualificado = objetivo + forma de pagamento + faixa de renda quando financiado, permitindo agendar com enquadramento "a confirmar" quando houver recusa. Coloquei isso como `criteriosQualificacao` no produto, marcado como pendente.

**6. Airbnb no discurso.** O playbook abre o Funil 3 com "unidades liberadas na convenção para Airbnb". O docx 03 proíbe essa frase antes da validação da convenção, e os dois checklists tratam a convenção como bloqueio de go-live.
*Recomendação:* fato `locacao_temporada` com `status: a_validar`. Quando a AAM confirmar o texto, ele vira proativo para Investidor e Viajante. Até lá os criativos 26 a 30 não deveriam rodar, e o gancho padrão do Investidor não pode citar "Airbnb liberado" (ajustei no arquivo).

**7. Perguntas depois do agendamento.** A quantidade e a ordem mudam entre as fontes (Servidor: 6 no playbook, 4 nos roteiros; o playbook pede prazo e objetivo, os roteiros não). Idade aparece em todas, mas o docx 01 diz "somente quando necessária ao processo comercial".
*Recomendação:* a persona lista os campos por prioridade, o agente pergunta só o que falta, no máximo 4. E vale a equipe justificar a idade no TBV: no Joy Lapa ela tem uso claro (prazo máximo do financiamento na Caixa), mas aqui não aparece motivo, e coletar só o necessário é o que a LGPD pede.

**8. Resgate e no-show.** Playbook: D+1, D+3, D+7 com encerramento. Roteiros: D+1 e D+3, que encerra e manda para a Carteira. No-show: +30 min (playbook), +1h30 (roteiros) ou aferição entre +1h e +1h30. O desenho da Fase 1 é outro: nudges só dentro da janela de 24h, nada depois das 22h, pergunta pós-visita 1h depois do horário, lead parado marcado para remarketing em 3 dias sem envio, e o agente não encerra a conversa por conta própria.
*Recomendação:* manter o desenho da Fase 1 e avisar a equipe que não existe D+3 nem D+7 com template. Os textos deles podem servir de referência de tom para os nudges.

**9. Visita confirmada ou só preferência.** Os docx dizem que o agente não pode confirmar visita sem confirmação real do sistema ou da equipe. Na Fase 1 o lead agenda dentro da janela do produto, sem limite por horário, então o agente confirma.
*Recomendação:* manter, deixando claro para a equipe que a incorporadora precisa honrar qualquer horário dentro da janela cadastrada.

**10. Investidor premium = 2 dormitórios.** O docx 03 pede validação dessa associação.
*Recomendação:* tratar como tendência na persona, não como regra.

**11. Fatos que o playbook trata como certos e os docx pedem para validar:** janela 8h às 20h, visita de 20 minutos, 550 m do Metrô Anhangabaú e demais distâncias, nomes oficiais das áreas comuns.
*Recomendação:* carregar como `a_validar` até a AAM confirmar. A janela de visitas precisa estar validada antes do go-live, senão o agente não tem como agendar.

**12. Personas sem trilha.** O PDF traz Jovem (quem decide e paga são os pais), Profissional Sênior e Investidor Residencial, que não têm funil. O Solteiro LGBTQIA+ (criativos 18 a 25, pausado) nem aparece no PDF.
*Recomendação:* não criar configuração agora. Esses leads caem no comportamento padrão do núcleo, que é a rota de contingência. A lição do Jovem (quem conversa não é quem decide) vale para qualquer produto e já entrou no núcleo.

**13. Especialista ou corretor.** O Investidor fala com o "especialista de investimentos", as outras personas com o "especialista" ou o "corretor".
*Recomendação:* `rotuloAtendente` no produto, com sobrescrita por persona.

---

## 5. Pendências de dados (bloqueiam o go-live)

Consolidado dos dois checklists com o que faltou nos materiais:

1. Preço "a partir de" por tipologia e por categoria de unidade.
2. Texto exato da convenção sobre locação por temporada nas unidades de mercado livre.
3. Portaria 24h (confirmação formal da AAM).
4. Condomínio e IPTU de referência, com periodicidade.
5. Regras de acesso à sauna e ao mirante.
6. Janela de visitas e duração da visita, como compromisso operacional.
7. Distâncias e nomes oficiais das áreas comuns.
8. Quais unidades têm vaga.
9. **Ganchos por criativo:** só vieram os ganchos padrão de cada persona. Os 35 ganchos individuais (`{GANCHO}` por vídeo) não estão em nenhum material.
10. Como o ID do anúncio chega (referral da Meta ou código no texto pré-preenchido).
