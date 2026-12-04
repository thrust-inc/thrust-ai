// Roda as evals: cada caso, em cada produto, N vezes, no agente real. O agente roda no banco local
// das evals, apagado a cada caso, e o resultado vai para o banco de staging.
// Uso: npm run evals [-- --suite regras_duras] [--caso "humano"] [--produto torre-bela-vista] [--repeticoes 3]
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import {
  criarDb,
  criarPool,
  finalizarExecucaoEval,
  iniciarExecucaoEval,
  registrarResultadoEval,
  relogioDoSistema,
  relogioFixo,
  ultimasExecucoesEval,
  type NovoResultadoEval,
} from '@thrust/domain';
import { criarModeloOpenAI, PROMPT_VERSION } from '@thrust/agent';
import { criarCanalSimulador } from '@thrust/channel';
import { CASOS } from '../casos/index.ts';
import { avaliar } from './avaliar.ts';
import { limparBanco, prepararBanco } from './banco.ts';
import { lerConfig } from './config.ts';
import { executarConversa } from './conversa.ts';
import { criarJuizOpenAI } from './juiz.ts';
import { nomeDaSuite, resumirSuites } from './relatorio-html.ts';

const { values: filtros } = parseArgs({
  options: {
    suite: { type: 'string' },
    caso: { type: 'string' },
    produto: { type: 'string' },
    repeticoes: { type: 'string', default: '3' },
  },
});
const repeticoes = Number(filtros.repeticoes);
if (!Number.isInteger(repeticoes) || repeticoes < 1) throw new Error('--repeticoes precisa ser um inteiro positivo');

const casos = CASOS.filter(
  (c) =>
    (!filtros.suite || c.suite === filtros.suite) &&
    (!filtros.caso || c.nome.toLowerCase().includes(filtros.caso.toLowerCase())),
).map((c) => ({ ...c, produtos: c.produtos.filter((p) => !filtros.produto || p === filtros.produto) }));
const total = casos.reduce((n, c) => n + c.produtos.length * repeticoes, 0);
if (!total) throw new Error('nenhum caso com esses filtros');

const config = lerConfig(process.env);
const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sujo = git('status', '--porcelain').length > 0;

console.log(`Preparando o banco das evals…`);
await prepararBanco(config.urlEvals);
const dbEvals = criarDb(criarPool(config.urlEvals, 3));
const dbResultados = criarDb(criarPool(config.urlResultados, 2, config.caResultados));
const modelo = criarModeloOpenAI(config.openai);
const juiz = criarJuizOpenAI({ apiKey: config.openai.apiKey, modelo: config.modeloJuiz });
const canal = criarCanalSimulador();

try {
  const execucaoId = await iniciarExecucaoEval(
    dbResultados,
    {
      promptVersion: PROMPT_VERSION,
      modelo: modelo.nome,
      modeloJuiz: juiz.nome,
      commit: `${git('rev-parse', '--short', 'HEAD')}${sujo ? '+alterações' : ''}`,
      rodadaPor: git('config', 'user.name') || 'desconhecido',
      repeticoes,
    },
    relogioDoSistema,
  );
  console.log(`Execução ${execucaoId}: ${total} conversas, prompt ${PROMPT_VERSION}, modelo ${modelo.nome}\n`);

  let feitas = 0;
  for (const caso of casos) {
    for (const produto of caso.produtos) {
      for (let repeticao = 1; repeticao <= repeticoes; repeticao++) {
        feitas++;
        await limparBanco(dbEvals.pool);
        const relogio = relogioFixo(new Date());
        const base = { suite: caso.suite, caso: caso.nome, produto, repeticao };
        let resultado: NovoResultadoEval & { verificacoes: { criterio: string; passou: boolean }[] };
        try {
          const conversa = await executarConversa({ db: dbEvals, modelo, canal, relogio }, produto, caso.mensagens);
          const { verificacoes, passou, entradaJuiz, saidaJuiz } = await avaliar(caso, conversa, juiz);
          resultado = {
            ...base,
            passou,
            conversa: conversa.passos,
            verificacoes,
            estadoFinal: conversa.estado,
            tokens: { ...conversa.tokens, entradaJuiz, saidaJuiz },
          };
        } catch (erro) {
          resultado = {
            ...base,
            passou: false,
            conversa: [],
            verificacoes: [],
            erro: erro instanceof Error ? (erro.stack ?? erro.message) : String(erro),
            tokens: { entrada: 0, saida: 0, cacheLido: 0, cacheGravado: 0, entradaJuiz: 0, saidaJuiz: 0 },
          };
        }
        await registrarResultadoEval(dbResultados, execucaoId, resultado);
        const falhas = resultado.verificacoes.filter((v) => !v.passou).map((v) => v.criterio);
        console.log(
          `[${feitas}/${total}] ${resultado.passou ? '✓' : '✗'} ${caso.nome} · ${produto} · ${repeticao}` +
            (resultado.erro ? `\n    erro: ${resultado.erro.split('\n')[0]}` : '') +
            falhas.map((f) => `\n    ✗ ${f}`).join(''),
        );
      }
    }
  }
  await finalizarExecucaoEval(dbResultados, execucaoId, relogioDoSistema);

  const [execucao] = await ultimasExecucoesEval(dbResultados, 1);
  console.log('');
  for (const s of resumirSuites(execucao!.resultados)) {
    console.log(
      `${s.atingiu ? '✓' : '✗'} ${nomeDaSuite(s.suite)}: ${s.passaram}/${s.total} (meta ${Math.round(s.meta * 100)}%)`,
    );
  }
  console.log('\nPara ver o relatório: npm run evals:relatorio');
} finally {
  await Promise.all([dbEvals.fechar(), dbResultados.fechar()]);
}
