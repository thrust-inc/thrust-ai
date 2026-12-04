import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { lerArquivoProduto } from '@thrust/domain';
import { INSTRUCOES, DEFINICOES_TOOLS, lerNucleo } from '../../src/index.ts';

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
