// Gera o relatório da última execução das evals, comparada com a anterior, e abre no navegador.
// O HTML fica em packages/evals/relatorios/, fora do git, e sai de novo do banco quando quiser.
// Uso: npm run evals:relatorio
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { criarDb, criarPool, ultimasExecucoesEval } from '@thrust/domain';
import { gerarRelatorio } from './relatorio-html.ts';

const url = process.env.EVALS_RESULTADOS_URL;
if (!url) throw new Error('EVALS_RESULTADOS_URL não definida (veja .env.example)');
const db = criarDb(criarPool(url, 1, process.env.EVALS_RESULTADOS_CA_CERT || undefined));
try {
  const [ultima, anterior] = await ultimasExecucoesEval(db, 2);
  if (!ultima) throw new Error('nenhuma execução das evals gravada ainda: rode npm run evals');
  const pasta = fileURLToPath(new URL('../relatorios/', import.meta.url));
  mkdirSync(pasta, { recursive: true });
  const arquivo = `${pasta}evals-${ultima.iniciadaEm.toISOString().replaceAll(':', '-').slice(0, 16)}.html`;
  writeFileSync(arquivo, gerarRelatorio(ultima, anterior));
  console.log(arquivo);
  if (process.platform === 'darwin') execFileSync('open', [arquivo]);
} finally {
  await db.fechar();
}
