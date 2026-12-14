// Evals do verificador do portão de triagem (A46): cada caso vai ao modelo de verdade, N vezes, e o
// que se compara é a decisão do portão. Sem banco: a leitura passa pelas mesmas funções do DOMAIN.
// Uso: npm run evals:portao [-- --repeticoes 3] [--modelo gpt-6.1-terra]
import { parseArgs } from 'node:util';
import { decidirPortao, nomeConferido, type DecisaoPortao } from '@thrust/domain';
import { criarVerificadorOpenAI, PRAZO_VERIFICADOR_MS } from '@thrust/agent';
import { CASOS_PORTAO, type CasoPortao, type EsperadoPortao } from '../casos/portao.ts';

/** Poucas de propósito: com muitas chamadas seguidas, a API fica bem mais lenta, e a demora medida engana. */
const SIMULTANEAS = 2;

const { values } = parseArgs({
  options: { repeticoes: { type: 'string', default: '3' }, modelo: { type: 'string' } },
});
const repeticoes = Number(values.repeticoes);
if (!Number.isInteger(repeticoes) || repeticoes < 1) throw new Error('--repeticoes precisa ser um inteiro positivo');
const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) throw new Error('OPENAI_API_KEY não definida (veja .env.example)');
const verificador = criarVerificadorOpenAI({
  apiKey,
  modelo: values.modelo || process.env.OPENAI_MODEL_PORTAO || 'gpt-6.1-terra',
});

function comoEsperado(d: DecisaoPortao): EsperadoPortao | 'abre: verificador falhou' {
  if (d.acao === 'perguntar') return d.etapa === 'pergunta' ? 'pergunta do produto' : 'pergunta do nome';
  if (d.acao === 'abrir') return `abre: ${d.motivo.replace('_', ' ')}` as EsperadoPortao;
  return 'não respondeu';
}

type Execucao = { caso: CasoPortao; saiu: string; leitura: string; passou: boolean; ms: number; tokens: number };

async function executar(caso: CasoPortao): Promise<Execucao> {
  const nomeOferecido = caso.nomeOferecido ?? null;
  const inicio = performance.now();
  // Sem o prazo da produção: aqui a demora é medida, e não derruba o caso.
  const { leitura, uso } = await verificador.verificar(
    { etapa: caso.etapa, pergunta: caso.pergunta, nomeOferecido, textos: caso.textos },
    { signal: AbortSignal.timeout(60_000) },
  );
  const ms = performance.now() - inicio;
  const decisao = decidirPortao(
    { etapa: caso.etapa, resposta: caso.etapa === 'nome' ? 'já respondeu' : null, nome: null, tentativas: 0 },
    { ...leitura, nome: nomeConferido(leitura.nome, caso.textos, nomeOferecido) },
    caso.textos.join('\n'),
  );
  const saiu = comoEsperado(decisao);
  return {
    caso,
    saiu: decisao.nome ? `${saiu} (${decisao.nome})` : saiu,
    leitura: JSON.stringify(leitura),
    passou: saiu === caso.espera && decisao.nome === (caso.nome ?? null),
    ms,
    tokens: uso.tokensEntrada + uso.tokensSaida,
  };
}

const fila = CASOS_PORTAO.flatMap((c) => Array.from({ length: repeticoes }, () => c));
console.log(`${CASOS_PORTAO.length} casos, ${repeticoes} vezes cada, em ${verificador.nome}\n`);
const execucoes: Execucao[] = [];
await Promise.all(
  Array.from({ length: SIMULTANEAS }, async () => {
    for (let caso = fila.shift(); caso; caso = fila.shift()) execucoes.push(await executar(caso));
  }),
);

for (const caso of CASOS_PORTAO) {
  const falhas = execucoes.filter((e) => e.caso === caso && !e.passou);
  if (!falhas.length) continue;
  const esperado = caso.nome ? `${caso.espera} (${caso.nome})` : caso.espera;
  console.log(`✗ [${caso.etapa}] ${caso.textos.join(' | ')}\n    esperado: ${esperado}`);
  for (const f of falhas) console.log(`    saiu: ${f.saiu}  ${f.leitura}`);
}
// O erro mais caro: quem respondeu ou pediu algo acaba em silêncio.
const caladas = execucoes.filter((e) => e.saiu.startsWith('não respondeu') && e.caso.espera !== 'não respondeu').length;
const ms = execucoes.map((e) => e.ms).sort((a, b) => a - b);
const percentil = (p: number) => Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * p))]!);
const passaram = execucoes.filter((e) => e.passou).length;
console.log(
  [
    `\n${passaram}/${execucoes.length} certas (${((100 * passaram) / execucoes.length).toFixed(1)}%)`,
    `responderam ou pediram algo e ficariam sem resposta: ${caladas}`,
    `demora: mediana ${percentil(0.5)} ms, p95 ${percentil(0.95)} ms, maior ${percentil(1)} ms; acima do prazo de ${PRAZO_VERIFICADOR_MS} ms: ${ms.filter((x) => x > PRAZO_VERIFICADOR_MS).length}`,
    `tokens por chamada: ${Math.round(execucoes.reduce((n, e) => n + e.tokens, 0) / execucoes.length)}`,
  ].join('\n'),
);
process.exitCode = passaram === execucoes.length ? 0 : 1;
