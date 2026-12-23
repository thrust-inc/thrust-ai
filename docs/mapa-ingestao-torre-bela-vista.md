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

O núcleo é o prompt fixo e o schema das tools; o produto e a persona com o anúncio ficam no banco e chegam por tool. O modelo está no [schema](plan/schema-fase-1.md) (A19).

**Persona fica no Produto, não na Tipologia.** Toda persona trabalha mais de uma planta (o Investidor foca no studio mas "sempre cita o 2 dormitórios"; o Casal abre pelo 2 dormitórios e oferece o studio a quem está sozinho). Quem define a persona é o criativo, e a ligação com a tipologia é só uma preferência (`tipologiasFoco`, `categoriasElegiveis`).

**Por que não há cadastro global de persona:** os materiais do Joy Lapa, Lagú e SWA Horizon mostram personas de mesmo nome com regras opostas (Airbnb liberado no TBV só nas unidades de mercado livre, proibido no Joy Lapa; composição de renda vetada no discurso do TBV e argumento central no Joy Lapa), além de muitas personas que só existem num produto. Com herança, a sobrescrita por produto cobriria quase todos os campos.

**Divisão entre persona e produto:** o que é verdade do produto (locação por temporada, composição de renda, vagas, usos e faixas de renda) fica num bloco `politicas` do Produto. A persona carrega o que pode repetir à vontade (tom, gancho, perguntas, argumentos, armadilhas), referências ao produto (`tipologiasFoco`, `categoriasElegiveis`) e `instrucoesPorPolitica`, que dizem como agir diante de cada política. Assim, quando a AAM validar a convenção, a mudança acontece em um lugar só e vale para o Investidor e o Viajante ao mesmo tempo.

---

## 3. Mapa: cada bloco do material e seu destino

### 3.1 Núcleo (system prompt e schema das tools)

As regras de conversa (docx M10 e regras globais do playbook), a abertura pelo anúncio, o gatilho de preço, "nunca fechar portas de planta", a linguagem sem siglas internas, o convite por sinais, as perguntas complementares, o compliance, o método de objeção e a estrutura da ficha de handoff (M11) estão no [nucleo.md](../packages/agent/prompts/nucleo.md), sem menção ao produto. O material é a fonte, e o prompt é a versão que vale.

Uma regra do playbook parecia de núcleo e não é: "nunca dizer que somar rendas facilita" virou `politicas.composicaoRenda` do produto, porque no Joy Lapa a soma de rendas é argumento aprovado.

### 3.2 e 3.3 Produto, persona e anúncio

O que é do produto e das personas está no [torre-bela-vista.json](../packages/domain/catalogo/torre-bela-vista.json). Item preenchido vale; item em branco não tem resposta, e o agente diz que o especialista confirma. O que falta confirmar fica na seção 5.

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
| Carteira de Conversão com redirecionamento manual | O produto entra com a indicação `nenhum`: o agente não sugere outros produtos, e o lead sem produto a indicar fica marcado para a equipe no painel (A37, etapa 3D do plano) |
| Lembrete com o nome do especialista | A Fase 1 não tem esse dado |
| Banco de imagens | Os próprios docx (M14) tratam como etapa futura |

---

## 4. Divergências que precisam de decisão

Todos os itens foram decididos em 02/dez/2026, sem depender do time negocial. Princípio geral: o agente não segue script. O núcleo define como ele conduz e o que ele nunca faz; os roteiros e o playbook servem de referência de como ele soa, não de regra.

**1. Script ou linha de raciocínio.** O playbook v2.1 numera mensagens; os docx de 26/nov dizem o contrário.
*Decisão:* raciocínio no núcleo; scripts e roteiros viram exemplos de tom na persona.

**2. Momento do convite.** Playbook: 5ª mensagem. Roteiros: 6ª no Servidor e "entre a 4ª e a 5ª" nas diretrizes. Docx: quando houver sinais, com a 5ª ou 6ª como referência.
*Decisão:* o convite vem quando o lead estiver qualificado (item 5). Sem teto de perguntas: o campo `limitePerguntasAntesDoConvite` saiu da persona e do schema.

**3. Uso do nome.** Playbook: em todas as mensagens. Roteiros: em 3 pontos (após a apresentação, no convite, na confirmação). Docx 01 sugere uma abertura que nem pede o nome; docx 02 a 04 tornam o nome obrigatório no primeiro contato.
*Decisão:* pedir na primeira mensagem quando não houver no contexto. Os 3 pontos dos roteiros são referência, não regra: o núcleo pede uso moderado, nunca em toda mensagem.

**4. Uma pergunta por mensagem.** O playbook é estrito, mas os próprios roteiros quebram a regra: Casal ("FGTS ou entrada? E em qual região trabalham?"), Viajante etapa 2 do playbook ("de qual cidade e com que frequência?"), lead direto do Servidor (nome + órgão). Os docx admitem perguntas complementares juntas.
*Decisão:* sem restrição por enquanto. Se perguntas acumuladas virarem problema, os evals mostram e a regra volta.

**5. Lead qualificado.** Playbook: SQL exige triagem, renda ou pagamento compatível e janela aceita. Docx: renda nunca condiciona o agendamento.
*Decisão:* lead qualificado é o requisito mínimo para o atendimento humano (visita, reunião ou transferência), e o julgamento é do agente, porque interesse real é subjetivo. Os dois pilares são **renda compatível** e **interesse real de compra**: curioso não é qualificado, mesmo com renda; quem prefere não informar a renda pode ser qualificado, se o interesse estiver claro.

A divisão entre agente e sistema:

| Parte | Quem decide | Como |
| :--- | :--- | :--- |
| Compatibilidade | Sistema (DOMAIN) | `criteriosQualificacao` do produto: objetivo e forma de pagamento conhecidos e, se financiado, faixa de renda dentro de alguma categoria do produto. "Prefiro não informar" não reprova; vira enquadramento a confirmar. Renda ou uso declarados fora de todas as categorias desqualificam |
| Interesse real | Agente | Marca o lead como qualificado citando os sinais que observou. O sistema recusa a marcação se a compatibilidade não bate, e grava os sinais para auditoria e eval |

Os sinais de interesse real e de curiosidade e a regra de decisão (dois sinais, um deles prazo, recursos ou motivação concreta) estão no [nucleo.md](../packages/agent/prompts/nucleo.md), na qualificação, porque valem para qualquer produto.

**6. Airbnb no discurso.** O playbook abre o Funil 3 com "unidades liberadas na convenção para Airbnb". O docx 03 proíbe essa frase antes da validação da convenção, e os dois checklists tratam a convenção como bloqueio de go-live.
*Decisão:* a locação por temporada está confirmada no Torre Bela Vista só nas unidades de mercado livre; nas faixas de renda (HMP e HIS-2) vale a lei municipal, que a proíbe e restringe também o aluguel tradicional. Pelo Decreto 63.130/2024, alterado pelo 64.244/2025:
- quem compra precisa comprovar, com certidão, que a renda familiar cabe na faixa;
- por 10 anos, a unidade só pode ser alugada para família também dentro da faixa, com certidão e cláusula no contrato, e o aluguel não passa de 30% da renda máxima da faixa;
- aluguel de curta duração não conta como moradia para o regime, e a Prefeitura trata isso como proibição expressa.

Os 10 anos contam da expedição do certificado de conclusão (o Habite-se), pelo decreto, ou da venda à família enquadrada, pela Lei 16.050/2014, art. 47, §8º. A lei prevalece, mas o agente diz só "durante 10 anos", sem marco inicial. A exigência de não ter outro imóvel residencial, citada na página da Secretaria de Habitação, não aparece no decreto nem na Portaria SEHAB 61/2024, que define os critérios de enquadramento (só renda familiar). Ela não entra como regra.

A regra entra como fato `regras_faixas_renda` (reativo), e a resposta aprovada sobre Airbnb cita a restrição. Fontes: [Decreto 63.130/2024 consolidado](https://legislacao.prefeitura.sp.gov.br/decreto-63130-de-19-de-janeiro-de-2024) e [página da Secretaria de Habitação](https://prefeitura.sp.gov.br/web/habitacao/w/his-e-hmp-entenda-quem-pode-acessar-os-im%C3%B3veis-e-como-funcionam-as-regras-da-habita%C3%A7%C3%A3o-popular-em-s%C3%A3o-paulo). A política fica preenchida e `proativo`, a persona Investidor Airbnb e os criativos 26 a 30 estão liberados, e o gancho do Investidor pode citar "Airbnb liberado". Continua proibido prometer diária, ocupação ou retorno.

**7. Perguntas depois do agendamento.** A quantidade e a ordem mudam entre as fontes (Servidor: 6 no playbook, 4 nos roteiros; o playbook pede prazo e objetivo, os roteiros não). Idade aparece em todas, mas o docx 01 diz "somente quando necessária ao processo comercial".
*Decisão:* sem rigidez. A persona lista os campos por prioridade e o agente pergunta só o que falta e o que ajuda o especialista, sem número fixo nem uma por mensagem. Coletar só o necessário: a idade saiu das perguntas do Torre Bela Vista, porque aqui não tem uso (no Joy Lapa tem, pelo prazo máximo do financiamento).

**8. Resgate e no-show.** Playbook: D+1, D+3, D+7 com encerramento. Roteiros: D+1 e D+3, que encerra e manda para a Carteira. No-show: +30 min (playbook), +1h30 (roteiros) ou aferição entre +1h e +1h30. O desenho da Fase 1 é outro: nudges só dentro da janela de 24h, nada depois das 22h, pergunta pós-visita 1h depois do horário, lead parado marcado para remarketing em 3 dias sem envio, e o agente não encerra a conversa por conta própria.
*Decisão:* segue o desenho da Fase 1. Não há D+3 nem D+7 com template; os textos da equipe servem só de referência de tom para os nudges.

**9. Visita confirmada ou só preferência.** Os docx dizem que o agente não pode confirmar visita sem confirmação real do sistema ou da equipe. Na Fase 1 o lead agenda dentro da janela do produto, sem limite por horário, então o agente confirma.
*Decisão:* mantido. O agente confirma qualquer horário dentro da janela cadastrada, e a incorporadora honra esse horário.

**10. Investidor premium = 2 dormitórios.** O docx 03 pede validação dessa associação.
*Decisão:* tendência na persona, não regra.

**11. Fatos que o playbook trata como certos e os docx pedem para validar:** janela 8h às 20h, visita de 20 minutos, 550 m do Metrô Anhangabaú e demais distâncias, nomes oficiais das áreas comuns.
*Decisão:* a janela de visitas (todos os dias, das 8h às 20h) e a duração de 20 minutos estão confirmadas e entram no catálogo. As distâncias seguem em branco, na seção 5.

**12. Personas sem trilha.** O PDF traz Jovem (quem decide e paga são os pais), Profissional Sênior e Investidor Residencial, que não têm funil. O Solteiro LGBTQIA+ (criativos 18 a 25, pausado) nem aparece no PDF.
*Decisão:* sem configuração agora. Esses leads caem na persona padrão do produto. A lição do Jovem (quem conversa não é quem decide) já está no núcleo.

**13. Especialista ou corretor.** O Investidor fala com o "especialista de investimentos", as outras personas com o "especialista" ou o "corretor".
*Decisão:* `rotuloAtendente` no produto, com sobrescrita por persona.

---

## 5. Pendências de dados (bloqueiam o go-live)

Consolidado dos dois checklists com o que faltou nos materiais. O que está aqui fica em branco no `torre-bela-vista.json` até ser confirmado.

Preço, condomínio e IPTU, sauna e mirante, distâncias, áreas comuns, vagas e a composição de renda (até 3 pessoas) chegaram do time negocial em 04/dez/2026 e estão no catálogo. A portaria 24h também foi respondida: a orientação é não dizer que o prédio terá portaria 24 horas. O que foi confirmado da segurança do prédio está no fato `seguranca_predio`.

Segue pendente:

1. **Ganchos por criativo (sem efeito desde 23/12/2026, quando o gancho saiu do sistema):** só vieram os ganchos padrão de cada persona. Os 35 ganchos individuais (`{GANCHO}` por vídeo) não estão em nenhum material.
