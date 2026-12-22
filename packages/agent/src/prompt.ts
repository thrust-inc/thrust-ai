// Instruções do agente: o núcleo, em prompts/nucleo.md, igual para todos os atendimentos, seguido da
// definição do modelo de atendimento, em texto. Os dois são fixos por modelo, então o prefixo
// continua aproveitável no cache de prompt. O objetivo da vez muda a cada turno e vai no contexto.
// O núcleo é lido uma vez, na subida: sem o arquivo, o import falha e o worker não sobe.
// A versão vai para Turns. Ela não é um nome manual: é o início do hash que o git dá ao arquivo do
// núcleo (git hash-object), junto com a versão da definição, então muda sozinha com o texto, e
// `git log --find-object=<hash> -- packages/agent/prompts/nucleo.md` leva ao commit e ao diff.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ContextoConduzido, ModeloDeAtendimento } from '@thrust/domain';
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

export const NUCLEO_DO_AGENTE = lerNucleo();
export const VERSAO_DO_NUCLEO = versaoDoNucleo();

/**
 * O contexto do turno muda a cada turno e fecha a entrada, depois do histórico: o cache de prompt
 * da OpenAI é por prefixo, então instruções e histórico continuam aproveitáveis entre turnos.
 */
export function itemContexto(contexto: ContextoConduzido): ItemEntrada {
  return { tipo: 'mensagem', papel: 'developer', texto: `# Contexto do turno\n\n${JSON.stringify(contexto)}` };
}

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

/** As instruções do turno: o núcleo e a definição do modelo de atendimento. */
export function instrucoesDoAtendimento(modelo: ModeloDeAtendimento): string {
  let texto = instrucoesPorVersao.get(modelo.versao);
  if (!texto) {
    texto = `${NUCLEO_DO_AGENTE}\n\n${textoDaDefinicao(modelo)}`;
    instrucoesPorVersao.set(modelo.versao, texto);
  }
  return texto;
}

/** Versão gravada no turno: a do núcleo e a da definição. */
export function versaoDoAtendimento(modelo: ModeloDeAtendimento): string {
  return `${VERSAO_DO_NUCLEO}+${modelo.versao}`;
}
