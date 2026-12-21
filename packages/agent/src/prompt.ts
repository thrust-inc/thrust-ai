// Prompt do núcleo, em prompts/nucleo.md: igual para todos os produtos, sem citar nenhum produto,
// persona ou código. O que é do produto e da persona chega pelo contexto do turno (A14) e pelas
// tools. O núcleo é lido uma vez, na subida: sem o arquivo, o import falha e o worker não sobe.
// A versão vai para Turns e para as evals. Ela não é um nome manual: é o início do hash que o git dá
// ao arquivo (git hash-object), então muda sozinha com o texto, e
// `git log --find-object=<hash> -- packages/agent/prompts/nucleo.md` leva ao commit e ao diff.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ContextoConduzido, ContextoTurno, ModeloDeAtendimento } from '@thrust/domain';
import type { ItemEntrada } from './modelo.ts';

const NUCLEO = new URL('../prompts/nucleo.md', import.meta.url);

function lerArquivo(arquivo: URL): Buffer {
  try {
    return readFileSync(arquivo);
  } catch (erro) {
    throw new Error(`prompt do núcleo não encontrado em ${arquivo.pathname}`, { cause: erro });
  }
}

export function lerNucleo(arquivo: URL = NUCLEO): string {
  const texto = lerArquivo(arquivo).toString('utf8').trim();
  if (!texto) throw new Error(`prompt do núcleo vazio em ${arquivo.pathname}`);
  return texto;
}

/** Versão do núcleo: os 7 primeiros caracteres do hash de blob do git, sobre os bytes do arquivo. */
export function versaoDoNucleo(arquivo: URL = NUCLEO): string {
  const bytes = lerArquivo(arquivo);
  const hash = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  return `nucleo@${hash.slice(0, 7)}`;
}

export const INSTRUCOES = lerNucleo();
export const PROMPT_VERSION = versaoDoNucleo();

/**
 * O contexto do turno muda a cada turno e fecha a entrada, depois do histórico: o cache de prompt
 * da OpenAI é por prefixo, então instruções e histórico continuam aproveitáveis entre turnos.
 */
export function itemContexto(contexto: ContextoTurno | ContextoConduzido): ItemEntrada {
  return { tipo: 'mensagem', papel: 'developer', texto: `# Contexto do turno\n\n${JSON.stringify(contexto)}` };
}

// Conversa conduzida por um modelo de atendimento: o núcleo é outro, curto e geral, e a definição
// do modelo vem logo depois dele, em texto. Os dois são fixos por modelo, então o prefixo continua
// aproveitável no cache. O objetivo da vez muda a cada turno e vai no contexto.
const NUCLEO_ATENDIMENTO = new URL('../prompts/nucleo-atendimento.md', import.meta.url);
export const INSTRUCOES_ATENDIMENTO = lerNucleo(NUCLEO_ATENDIMENTO);
const VERSAO_NUCLEO_ATENDIMENTO = versaoDoNucleo(NUCLEO_ATENDIMENTO).replace(/^nucleo@/, 'atendimento@');

/** A definição do modelo como o agente a lê. As opções que vêm do produto ficam para o contexto do turno. */
export function textoDaDefinicao({ definicao: d }: ModeloDeAtendimento): string {
  const linhas: string[] = [`# Modelo de atendimento: ${d.nome}`, ''];
  linhas.push('## Quem você é neste atendimento', '');
  linhas.push(`- Você se apresenta como ${d.agente.nome}.`, `- Tom: ${d.agente.tom}`, `- Ritmo: ${d.agente.ritmo}`);
  if (d.agente.maximoEmojis !== null) linhas.push(`- No máximo ${d.agente.maximoEmojis} emoji por mensagem.`);

  linhas.push('', '## Objetivos, nesta ordem', '');
  d.objetivos.forEach((o, i) => {
    linhas.push(`${i + 1}. ${o.chave}: ${o.dado}`);
    if (o.falaExemplo) linhas.push(`   - Exemplo de fala: "${o.falaExemplo}"`);
    if (o.orientacao) linhas.push(`   - ${o.orientacao}`);
    if (o.opcoesDoProduto) linhas.push('   - Opções: as do produto, que vêm no contexto do turno.');
    else if (o.opcoes.length) {
      linhas.push(`   - Opções: ${o.opcoes.map((x) => `${x.valor} ("${x.rotulo}")`).join('; ')}`);
    }
  });

  const travas = d.travas.filter((t) => t.alvo === 'objetivo');
  if (travas.length) {
    linhas.push('', '## O que só acontece depois', '');
    for (const t of travas) {
      if (t.alvo === 'objetivo') linhas.push(`- ${t.objetivo}: só depois de ${t.depoisDe.join(', ')}.`);
    }
  }

  if (d.passagens.length) {
    linhas.push('', '## Passagens', '');
    for (const p of d.passagens) {
      const quando = p.quando ?? 'o sistema avisa quando ela é devida';
      linhas.push(`- ${p.motivo} (${p.descricao}): ${quando}${p.fala ? ` Exemplo de fala: "${p.fala}"` : ''}`);
    }
  }

  if (d.orientacoes.length) {
    linhas.push('', '## Situações comuns', '');
    for (const o of d.orientacoes) {
      linhas.push(`- ${o.situacao}: ${o.conduta}${o.falaExemplo ? ` Exemplo de fala: "${o.falaExemplo}"` : ''}`);
    }
  }

  if (d.regrasDeConteudo.length) {
    linhas.push('', '## Nunca', '');
    for (const r of d.regrasDeConteudo) linhas.push(`- ${r}`);
  }
  return linhas.join('\n');
}

const instrucoesPorVersao = new Map<string, string>();

/** As instruções da conversa conduzida: o núcleo do atendimento e a definição do modelo. */
export function instrucoesDoAtendimento(modelo: ModeloDeAtendimento): string {
  let texto = instrucoesPorVersao.get(modelo.versao);
  if (!texto) {
    texto = `${INSTRUCOES_ATENDIMENTO}\n\n${textoDaDefinicao(modelo)}`;
    instrucoesPorVersao.set(modelo.versao, texto);
  }
  return texto;
}

/** Versão gravada no turno conduzido: a do núcleo do atendimento e a da definição. */
export function versaoDoAtendimento(modelo: ModeloDeAtendimento): string {
  return `${VERSAO_NUCLEO_ATENDIMENTO}+${modelo.versao}`;
}
