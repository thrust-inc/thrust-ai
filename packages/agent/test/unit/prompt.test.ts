import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lerArquivoProduto, lerModelosDeAtendimento } from '@thrust/domain';
import {
  INSTRUCOES,
  INSTRUCOES_ATENDIMENTO,
  DEFINICOES_TOOLS,
  PROMPT_VERSION,
  definicoesDasTools,
  instrucoesDoAtendimento,
  lerNucleo,
  textoDaDefinicao,
  versaoDoNucleo,
} from '../../src/index.ts';

const pasta = new URL('../../../domain/catalogo/', import.meta.url);
const cargas = readdirSync(pasta)
  .filter((a) => a.endsWith('.json'))
  .map((a) => lerArquivoProduto(JSON.parse(readFileSync(new URL(a, pasta), 'utf8'))));

/** Nomes e códigos carregados no banco, que o núcleo agnóstico nunca pode citar. */
const proibidos = cargas.flatMap((c) => [
  c.produto.nome,
  c.produto.codigo,
  c.tenant.nome,
  ...c.personas.filter((p) => !p.padrao).flatMap((p) => [p.codigo, p.nome]),
  ...c.categorias.map((x) => x.codigo),
  ...c.tipologias.flatMap((t) => [t.codigo, t.nome]),
]);
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cita = (texto: string, termo: string) =>
  new RegExp(`(?<![\\p{L}\\d_-])${escapar(termo)}(?![\\p{L}\\d_-])`, 'iu').test(texto);

test('o prompt do núcleo vem de prompts/nucleo.md', () => {
  const arquivo = readFileSync(new URL('../../prompts/nucleo.md', import.meta.url), 'utf8');
  assert.equal(INSTRUCOES, arquivo.trim());
  assert.match(INSTRUCOES, /^# Quem você é/);
});

test('sem o arquivo do núcleo, ou com ele vazio, a leitura falha e o worker não sobe', () => {
  assert.throws(() => lerNucleo(new URL('../../prompts/nao-existe.md', import.meta.url)), /prompt do núcleo/);
  assert.throws(() => lerNucleo(new URL('data:text/plain,')), /prompt do núcleo/);
});

test('a versão do prompt é o hash que o git dá ao arquivo do núcleo, sem nome manual', () => {
  const arquivo = new URL('../../prompts/nucleo.md', import.meta.url);
  const blob = execFileSync('git', ['hash-object', fileURLToPath(arquivo)], { encoding: 'utf8' }).trim();
  assert.equal(PROMPT_VERSION, `nucleo@${blob.slice(0, 7)}`);
});

test('qualquer mudança no texto muda a versão', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'nucleo-'));
  const escrever = (nome: string, texto: string) => {
    writeFileSync(join(pasta, nome), texto);
    return pathToFileURL(join(pasta, nome));
  };
  const a = versaoDoNucleo(escrever('a.md', 'texto do núcleo'));
  const b = versaoDoNucleo(escrever('b.md', 'texto do núcleo.'));
  assert.match(a, /^nucleo@[0-9a-f]{7}$/);
  assert.notEqual(a, b);
});

test('o núcleo diz o que fazer com a triagem do contexto (A46)', () => {
  const abertura = /# Abertura\n([\s\S]*?)\n# /.exec(INSTRUCOES)?.[1] ?? '';
  for (const termo of ['triagem', 'nomePreferido', 'resposta', '[aviso automático]']) {
    assert.ok(abertura.includes(termo), termo);
  }
});

test('o prompt do núcleo não contém o nome de nenhum produto, persona ou código de categoria do catálogo', () => {
  assert.ok(proibidos.length > 20);
  const citados = [...new Set(proibidos)].filter((t) => cita(INSTRUCOES, t));
  assert.deepEqual(citados, []);
});

test('as descrições das tools também não citam o catálogo', () => {
  const texto = JSON.stringify(DEFINICOES_TOOLS);
  assert.deepEqual(
    [...new Set(proibidos)].filter((t) => cita(texto, t)),
    [],
  );
});

test('as 13 tools estão definidas, sem ids de lead, conversa ou turno no schema', () => {
  assert.equal(DEFINICOES_TOOLS.length, 13);
  for (const t of DEFINICOES_TOOLS) {
    for (const campo of ['leadId', 'conversaId', 'turnId', 'tenantId']) {
      assert.ok(!(campo in t.parametros.properties), `${t.nome}.${campo}`);
    }
  }
});

// Conversa conduzida por um modelo de atendimento.
const TESTE = lerModelosDeAtendimento(new URL('../../../domain/test/unit/atendimento/modelos/', import.meta.url)).get(
  'teste',
)!;

test('o núcleo do atendimento é geral: não cita produto, persona, categoria nem modelo de atendimento', () => {
  const citados = [...new Set(proibidos)].filter((t) => cita(INSTRUCOES_ATENDIMENTO, t));
  assert.deepEqual(citados, []);
  for (const termo of ['Laura', 'MCMV', 'Minha Casa']) assert.ok(!INSTRUCOES_ATENDIMENTO.includes(termo), termo);
  // O que saiu do núcleo com a conversa conduzida.
  for (const termo of ['persona', 'marcarQualificado', 'conversaReal', 'triagem', 'registrarQualificacao']) {
    assert.ok(!INSTRUCOES_ATENDIMENTO.includes(termo), termo);
  }
});

test('as instruções da conversa conduzida são o núcleo do atendimento seguido da definição', () => {
  const texto = instrucoesDoAtendimento(TESTE);
  assert.ok(texto.startsWith(INSTRUCOES_ATENDIMENTO));
  assert.ok(texto.endsWith(textoDaDefinicao(TESTE)));
});

test('a definição vira texto com a identidade, os objetivos em ordem, as travas, as passagens e o que nunca dizer', () => {
  const texto = textoDaDefinicao(TESTE);
  assert.match(texto, /^# Modelo de atendimento: Modelo de teste/);
  assert.match(texto, /Você se apresenta como Bia\./);
  assert.match(texto, /No máximo 1 emoji por mensagem\./);
  const ordem = ['1. nome:', '2. moradia:', '3. renda:', '4. convite:'].map((t) => texto.indexOf(t));
  assert.ok(
    ordem.every((p, i) => p >= 0 && (i === 0 || p > ordem[i - 1]!)),
    'objetivos na ordem da definição',
  );
  assert.match(texto, /Opções: aluguel \("Moro de aluguel"\); familia/);
  assert.match(texto, /- convite: só depois de renda\./);
  assert.match(texto, /- pediu_pessoa \(Pediu para falar com uma pessoa\): O lead pede uma pessoa/);
  assert.match(texto, /- imovel_proprio \(Já tem imóvel próprio\): o sistema avisa quando ela é devida/);
  assert.match(texto, /## Nunca\n\n- Não promete aprovação de crédito\./);
});

test('as tools da conversa conduzida também não levam ids no schema', () => {
  for (const t of definicoesDasTools(['responder', 'registrarResposta', 'transferirParaHumano'], TESTE)) {
    for (const campo of ['leadId', 'conversaId', 'turnId', 'tenantId']) {
      assert.ok(!(campo in t.parametros.properties), `${t.nome}.${campo}`);
    }
  }
});
