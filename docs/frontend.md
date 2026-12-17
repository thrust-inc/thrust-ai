# Frontend do painel

O painel (`apps/web`) usa **Tailwind v4 com shadcn/ui**, na linha visual do site [gothrust.com.br](https://gothrust.com.br/). O site é feito na mesma base, com os tokens no padrão do shadcn, então cores, raio, sombra e fontes foram copiados do CSS dele.

## Onde fica cada coisa

| O quê | Onde |
| --- | --- |
| Tokens (cores, raio, sombra, fontes, animações) | `apps/web/app/globals.css` |
| Fontes, carregadas pelo `next/font` e servidas pelo próprio painel | `apps/web/app/layout.tsx` |
| Primitivos do shadcn (botão, campo, texto longo, seleção, caixa de marcar, rótulo, card, etiqueta, tabela, diálogo, rolagem, esqueleto de carregamento e toast do `sonner`) | `apps/web/components/ui/` |
| Padrões de produto | `apps/web/components/painel/` |
| Configuração do shadcn, para `npx shadcn add <componente>` | `apps/web/components.json` |

Os componentes do shadcn são arquivos do repositório, não uma dependência fechada: ajustar um deles é editar o arquivo.

## Linha visual

- **Monocromático.** Fundo quase branco, texto e botão principal quase pretos, cinzas para superfície e borda. O site não tem cor de marca.
- **Duas cores de estado, só do painel:** atenção (`warning`) para o que espera a equipe, e sucesso (`success`). Aparecem em etiqueta, ponto indicador e fundo leve de linha, nunca em botão.
- **Tema claro.** Os tokens do tema escuro do site estão no CSS (classe `.dark`), sem botão de troca.
- **Fontes:** Funnel Display nos títulos, com peso normal e tracking negativo. Funnel Sans no texto. Geist Mono em telefone e identificador.
- **Rótulo:** a classe `label-mono` (maiúsculas pequenas, espaçadas) para cabeçalho de coluna, estado e legenda.
- **Forma:** botões em pílula, cards com `rounded-2xl`, borda de 1 px e `shadow-soft`.
- **Ícones:** `lucide-react`, com traço de 1,5.

## Padrões de produto

Vêm das apresentações de features do site (agente de campanhas, atendimento, acompanhamento de venda e relatório).

| Componente | Uso |
| --- | --- |
| `CabecalhoPainel` | Topo de um painel: título, linha de estado e ações à direita. O avatar redondo é opcional: só o simulador usa. |
| `Bolha` e `Digitando` | Conversa. `nosso` é o lado de quem está na tela (preto, à direita) e `deles`, o outro (cinza, à esquerda). No CHAT, o nosso lado é o agente e a equipe. No simulador, é o lead. |
| `Ponto` | Indicador pulsante: algo acontece agora ou espera alguém. |
| `FaixaMetricas` | Números lado a lado no topo de uma lista. |
| `BarraLateral` | Marca, módulos da plataforma e, embaixo, quem está logado com o botão de sair. Em tela pequena vira uma faixa no topo. |
| `Abas` | Abas de um módulo, abaixo do título, com o contador de avisos não vistos. Cada aba é uma rota. |
| `useAvisos` | Lê os avisos não vistos que as abas contam: handoffs em Conversas, visitas em Visitas e indicações em Leads. |
| `Marca` | A palavra "thrust" como no site. |

## Estrutura de um módulo

Barra lateral à esquerda, com um item por módulo. O topo da barra leva só a palavra "thrust", sem o ícone. Dentro do módulo: título e abas, nessa ordem. O conteúdo vai até 100rem de largura, e o CHAT ocupa a altura da janela que sobra abaixo das abas, sem a página rolar. O Atendimento (`/atendimento`) é o primeiro, com as abas Triagem, Conversas, Visitas, Leads e, quando ligado, Simulador. Ele abre em Conversas. Na lista do CHAT, cada conversa tem a situação em texto, com uma bolinha: laranja na que espera a equipe e cinza nas outras. Não há etiqueta na lista nem no topo da conversa, e a marca de conversa real (A45) fica no painel do lead. Triagem e Conversas usam a mesma tela: a primeira tem páginas e filtro por estado, que rodam no banco e ficam na URL (`?estado=` e `?pagina=`), e a segunda, filtros na tela.

O módulo Usuários (`/usuarios`) tem as abas Pessoas, Papéis e Clientes. O item da barra lateral e cada aba só aparecem para quem tem a permissão (`lib/modulos.ts`), e a página confere a permissão de novo: esconder o item não protege nada. No painel, o tenant é chamado de cliente. A Thrust escolhe o cliente que a página mostra por `?cliente=`, e o DOMAIN confere se ela pode.

A página `/sem-acesso` recebe quem entrou mas ainda não está ligado a um cliente: segue a tela de login e só tem o botão de sair.

A página `/convite` é pública, aberta pelo link do e-mail, e segue a tela de login. O token vem no fragmento do endereço, é lido no navegador, tirado da barra de endereço e enviado só no corpo das requisições.

## Convenções

- Tela nova usa os tokens (`bg-card`, `text-muted-foreground`, `border-border`). Cor em hexadecimal e `style` inline não entram.
- A lógica fica no DOMAIN. A tela chama as funções de `@thrust/domain` em Server Components e Route Handlers, sempre com o `ctx` da sessão.
- O que muda sozinho é lido de novo só com a aba visível (A18): a conversa aberta a cada 3 s, e a lista do CHAT e o contador de avisos a cada 5 s. O simulador lê a cada 2 s, mesmo com a aba escondida.
- Filtro de lista (Todos, IA, Humano e Aguardando, nas Conversas) é aplicado na tela, sobre a lista que já chegou, e fica na URL (`?filtro=`). A regra de cada filtro tem teste unitário.
- A tela de login é a entrada da plataforma toda, e não leva texto do módulo de atendimento.
- Ação que muda dados (convidar, trocar papel, remover) vai por `fetch` a um Route Handler, e a lista é lida de novo com `router.refresh()`. O erro vem como código e vira mensagem na tela (`usuarios/acoes.ts`). Confirmação de ação que tira acesso usa `Dialog`.
