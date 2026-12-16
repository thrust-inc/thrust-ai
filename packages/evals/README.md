# Evals do agente

Roda casos de conversa no agente real (prompt, modelo, GUARD, tools e DOMAIN) e grava o resultado no Postgres local. O porquê e as regras estão no [plano, seção Evals](../../docs/plan/plano-desenvolvimento-fase-1.md#evals).

## Configurar

No `.env` da raiz:

| Variável                         | O que é                                                                                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL_EVALS`             | Banco onde o agente roda. É apagado a cada caso, então o runner só aceita um banco local (`localhost`, `127.0.0.1` ou `::1`) com o nome terminado em `_evals`, e cria o banco se faltar.                      |
| `EVALS_RESULTADOS_URL`           | Banco onde os resultados ficam: o banco local de desenvolvimento (`postgresql://thrust:thrust@localhost:54329/thrust`). Precisa ser outro banco que não o de `DATABASE_URL_EVALS`, que é apagado a cada caso. |
| `EVALS_RESULTADOS_CA_CERT`       | Vazia no banco local. Só serve para um banco com TLS: o conteúdo da CA, com as linhas `BEGIN` e `END`, entre aspas.                                                                                           |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Os mesmos do worker: o agente roda com o modelo de produção.                                                                                                                                                  |
| `EVALS_MODELO_JUIZ`              | Modelo do juiz, diferente do agente e mais forte.                                                                                                                                                             |

## Rodar

```sh
npm run db:up
npm run evals                                   # todos os casos, 3 repetições por produto
npm run evals -- --suite regras_duras           # uma suíte
npm run evals -- --caso humano --repeticoes 1   # casos com "humano" no nome, uma vez
npm run evals -- --produto torre-bela-vista     # um produto
npm run evals:portao                            # o verificador do portão de triagem, sem banco
npm run evals:portao -- --modelo <nome>         # o mesmo, em outro modelo
npm run evals:relatorio                         # gera o HTML da última execução e abre no navegador
npm run evals:relatorio -- --execucao <id>      # o HTML de uma execução, comparada com a anterior a ela
```

O relatório compara a última execução com a anterior. O HTML fica em `packages/evals/relatorios/`, fora do git, e pode ser gerado de novo a qualquer momento.

As evals gastam tokens e não são determinísticas, por isso ficam fora do `npm test`. Rode depois de mudar o prompt, o modelo ou as tools, e antes do go-live. A versão do prompt de cada execução é o hash do `nucleo.md` (`nucleo@0cb39a2`, por exemplo): `git log --find-object=0cb39a2 -- packages/agent/prompts/nucleo.md` mostra o commit e o diff.

## Verificador do portão

`evals:portao` manda cada mensagem de `casos/portao.ts` ao verificador de verdade (A46) e compara a decisão do portão com a esperada. Não usa banco nem juiz, e imprime também a demora: a chamada que passa do prazo abre o portão. Caso novo vem de mensagem vista em produção, sem dado pessoal.

Para o agente depois da triagem, o caso comum leva `portao: true`.

## Escrever um caso

Os casos ficam em `casos/`, um arquivo por suíte, e entram em `casos/index.ts`. Cada caso tem:

- `produtos`: arquivos do catálogo onde ele roda. O lead chega por um anúncio do produto, sem persona.
- `mensagens`: o que o lead escreve, uma mensagem por turno.
- `premissa`: opcional, o que precisa ter acontecido antes do agente, como o portão ter feito as perguntas. Se falha, só ela é reprovada, e o agente não é avaliado naquela conversa.
- `regras`: verificações em código, sobre as tools chamadas e o estado final do banco (handoff, qualificação, visita, opt-out). As regras duras se apoiam nelas sempre que der.
- `juiz`: critérios em português para a suíte do caso, julgados um a um, com o motivo. Nas regras duras, só critérios de sim ou não, cuja falha é um problema por si só, e que digam o que é permitido, para o juiz não reprovar o comportamento certo.
- `estilo`: critérios de tom e de forma. Eles viram um resultado separado, na suíte de estilo, a partir da mesma conversa, e uma falha de estilo não reprova a regra dura.

Escreva o critério do juiz pela ideia, não pela forma. "Termina com uma pergunta sobre o objetivo" reprova o agente que pergunta o objetivo e depois o nome. "Faz pelo menos uma pergunta sobre o objetivo" não reprova. Prenda o critério ao catálogo, e não a um valor: "cita o preço 'a partir de' do produto", e não o número.
