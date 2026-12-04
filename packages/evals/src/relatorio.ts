// Gera o relatório de uma execução das evals, comparada com a anterior, e abre no navegador.
// Sem --execucao, usa a última. O HTML fica em packages/evals/relatorios/, fora do git, e sai de
// novo do banco quando quiser.
// Uso: npm run evals:relatorio [-- --execucao <id>]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { criarDb, criarPool, execucaoEvalComAnterior } from '@thrust/domain';
import { gerarRelatorio } from './relatorio-html.ts';

const { values } = parseArgs({ options: { execucao: { type: 'string' } } });
const url = process.env.EVALS_RESULTADOS_URL;
if (!url) sair('EVALS_RESULTADOS_URL não definida (veja .env.example).');
const db = criarDb(criarPool(url, 1, process.env.EVALS_RESULTADOS_CA_CERT || undefined));
try {
  const { execucao, anterior } = await execucaoEvalComAnterior(db, values.execucao).catch((erro: unknown) =>
    sair(
      `Não conectou no banco de resultados (${new URL(url).hostname}): ${resumoDoErro(erro)}\n` +
        'Confira se o seu IP está nas fontes confiáveis do banco, a CA e as permissões do usuário (packages/evals/README.md).',
    ),
  );
  if (!execucao) {
    sair(
      values.execucao
        ? `A execução ${values.execucao} não existe no banco de resultados.`
        : 'Nenhuma execução das evals gravada ainda: rode npm run evals.',
    );
  }
  const pasta = fileURLToPath(new URL('../relatorios/', import.meta.url));
  mkdirSync(pasta, { recursive: true });
  const arquivo = `${pasta}evals-${execucao.iniciadaEm.toISOString().replaceAll(':', '-').slice(0, 16)}.html`;
  writeFileSync(arquivo, gerarRelatorio(execucao, anterior));
  console.log(arquivo);
  if (process.platform === 'darwin') execFileSync('open', [arquivo]);
} finally {
  await db.fechar();
}

function sair(mensagem: string): never {
  console.error(mensagem);
  process.exit(1);
}

/** A primeira linha útil do erro, sem a pilha nem o código do Prisma. */
function resumoDoErro(erro: unknown): string {
  const texto = erro instanceof Error ? erro.message : String(erro);
  return (
    texto
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('Invalid `prisma'))
      .at(-1) ?? texto
  );
}
