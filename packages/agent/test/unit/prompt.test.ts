import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lerArquivoProduto } from '@thrust/domain';
import { INSTRUCOES, DEFINICOES_TOOLS, PROMPT_VERSION, lerNucleo, versaoDoNucleo } from '../../src/index.ts';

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
