import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lerArquivoProduto, lerModelosDeAtendimento, pastaDosModelos } from '@thrust/domain';
import {
  NUCLEO_DO_AGENTE,
  NOMES_DAS_TOOLS,
  VERSAO_DO_NUCLEO,
  definicoesDasTools,
  instrucoesDoAtendimento,
  lerNucleo,
  textoDaDefinicao,
  versaoDoAtendimento,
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

const TESTE = lerModelosDeAtendimento(new URL('../../../domain/test/unit/atendimento/modelos/', import.meta.url)).get(
  'teste',
)!;

test('o núcleo vem de prompts/nucleo.md', () => {
  const arquivo = readFileSync(new URL('../../prompts/nucleo.md', import.meta.url), 'utf8');
  assert.equal(NUCLEO_DO_AGENTE, arquivo.trim());
  assert.match(NUCLEO_DO_AGENTE, /^# Quem você é/);
});

test('sem o arquivo do núcleo, ou com ele vazio, a leitura falha e o worker não sobe', () => {
  assert.throws(() => lerNucleo(new URL('../../prompts/nao-existe.md', import.meta.url)), /prompt do núcleo/);
  assert.throws(() => lerNucleo(new URL('data:text/plain,')), /prompt do núcleo/);
});

test('a versão do núcleo é o hash que o git dá ao arquivo, sem nome manual', () => {
  const arquivo = new URL('../../prompts/nucleo.md', import.meta.url);
  const blob = execFileSync('git', ['hash-object', fileURLToPath(arquivo)], { encoding: 'utf8' }).trim();
  assert.equal(VERSAO_DO_NUCLEO, `nucleo@${blob.slice(0, 7)}`);
});

test('qualquer mudança no texto muda a versão', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nucleo-'));
  const escrever = (nome: string, texto: string) => {
    writeFileSync(join(dir, nome), texto);
    return pathToFileURL(join(dir, nome));
  };
  const a = versaoDoNucleo(escrever('a.md', 'texto do núcleo'));
  const b = versaoDoNucleo(escrever('b.md', 'texto do núcleo.'));
  assert.match(a, /^nucleo@[0-9a-f]{7}$/);
  assert.notEqual(a, b);
});

test('a versão gravada no turno junta a do núcleo e a da definição', () => {
  assert.equal(versaoDoAtendimento(TESTE), `${VERSAO_DO_NUCLEO}+${TESTE.versao}`);
});

test('o núcleo é geral: não cita produto, persona, categoria nem modelo de atendimento', () => {
  assert.ok(proibidos.length > 20);
  const citados = [...new Set(proibidos)].filter((t) => cita(NUCLEO_DO_AGENTE, t));
  assert.deepEqual(citados, []);
  // Nada do que é de um modelo de atendimento: o programa vem da definição.
  for (const m of lerModelosDeAtendimento(pastaDosModelos()).values()) {
    assert.ok(!cita(NUCLEO_DO_AGENTE, m.definicao.nome), m.definicao.nome);
  }
  assert.doesNotMatch(NUCLEO_DO_AGENTE, /Minha Casa/);
});

test('o núcleo não traz a conduta que saiu com os modelos de atendimento', () => {
  for (const termo of [
    'persona',
    'marcarQualificado',
    'conversaReal',
    'triagem',
    'registrarQualificacao',
    'buscarProdutos',
    'definirPerfilComprador',
  ]) {
    assert.ok(!NUCLEO_DO_AGENTE.includes(termo), termo);
  }
});

test('as instruções do turno são o núcleo seguido da definição', () => {
  const texto = instrucoesDoAtendimento(TESTE);
  assert.ok(texto.startsWith(NUCLEO_DO_AGENTE));
  assert.ok(texto.endsWith(textoDaDefinicao(TESTE)));
});

test('a definição vira texto com os objetivos em ordem, as travas, as passagens e o que nunca dizer', () => {
  const texto = textoDaDefinicao(TESTE);
  assert.match(texto, /^# Modelo de atendimento: Modelo de teste/);
  // Quem a agente é, o tom e o ritmo são do núcleo, iguais em todo atendimento.
  assert.doesNotMatch(texto, /Quem você é|se apresenta como|Tom:|Ritmo:|emoji/);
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

test('as tools estão definidas, sem ids no schema e sem citar o catálogo', () => {
  const tools = definicoesDasTools(NOMES_DAS_TOOLS, TESTE);
  assert.deepEqual(
    tools.map((t) => t.nome),
    [
      'responder',
      'registrarResposta',
      'encerrarConversa',
      'enviarMidia',
      'consultarProduto',
      'obterJanelaVisitas',
      'agendarVisita',
      'transferirParaHumano',
      'alterarVisita',
      'registrarResultadoVisita',
    ],
  );
  for (const t of tools) {
    for (const campo of ['leadId', 'conversaId', 'turnId', 'tenantId', 'produtoId']) {
      assert.ok(!(campo in t.parametros.properties), `${t.nome}.${campo}`);
    }
  }
  const texto = JSON.stringify(tools);
  assert.deepEqual(
    [...new Set(proibidos)].filter((t) => cita(texto, t)),
    [],
  );
});

test('a identidade é do núcleo: o nome da agente, o tom e o ritmo, sem limite de emoji', () => {
  assert.match(NUCLEO_DO_AGENTE, /Você se apresenta como Laura\./);
  assert.match(NUCLEO_DO_AGENTE, /Tom:/);
  assert.match(NUCLEO_DO_AGENTE, /Ritmo:/);
  assert.doesNotMatch(NUCLEO_DO_AGENTE, /emoji/i);
});
