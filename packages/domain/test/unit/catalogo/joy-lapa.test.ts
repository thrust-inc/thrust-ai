// O arquivo do Joy Lapa: lido, completo e com o que o mapa de ingestão decidiu para o produto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { acharTermoReservado, avaliarProdutoCompleto, lerArquivoProduto } from '../../../src/index.ts';

const JOY = JSON.parse(readFileSync(new URL('../../../catalogo/joy-lapa.json', import.meta.url), 'utf8'));
const c = lerArquivoProduto(JOY);

test('o Joy Lapa é lido e está completo para ficar ativo', () => {
  assert.equal(c.tenant.nome, 'Cavazani');
  assert.equal(c.produto.codigo, 'joy_lapa');
  assert.equal(c.produto.status, 'ativo');
  assert.equal(c.produto.estagioObra, 'lancamento');
  assert.deepEqual(avaliarProdutoCompleto(c).faltando, []);
});

test('a visita é no stand, e não no endereço da obra', () => {
  assert.match(c.produto.endereco ?? '', /Suraia Aidar Menon, 1917/);
  assert.match(c.produto.enderecoVisita ?? '', /Ermano Marchetti, 381/);
  assert.deepEqual(c.produto.formatosAtendimento, ['visita_presencial']);
  assert.ok(c.personas.every((p) => p.formatosAtendimento.every((f) => f === 'visita_presencial')));
});

test('toda unidade é de faixa de renda, só para moradia, e quem tem imóvel próprio não compra', () => {
  assert.deepEqual(
    c.categorias.map((x) => [x.codigo, x.tetoRendaSm, x.usosPermitidos]),
    [
      ['HIS-1', 3, ['moradia']],
      ['HIS-2', 6, ['moradia']],
      ['HMP', 10, ['moradia']],
    ],
  );
  assert.ok(c.tipologias.every((t) => t.categoria && t.precoMin));
  assert.equal(c.produto.criteriosQualificacao.semImovelProprio, true);
  // Regra da Prefeitura não tem contorno; renda mínima, região e prazo têm (composição de renda, por exemplo).
  assert.deepEqual(c.produto.criteriosQualificacao.impeditivos, ['uso', 'rendaAcimaDoTeto', 'imovelProprio']);
  assert.ok(c.produto.criteriosQualificacao.obrigatorios.includes('faixaRenda'));
  assert.equal(c.produto.rendaMinima, 3800);
});

test('o lead fica sabendo da renda atendida, num fato proativo sem termo reservado', () => {
  const renda = c.notas.find((n) => n.titulo === 'renda_atendida');
  assert.equal(renda?.exposicao, 'proativo');
  assert.match(renda!.texto, /3\.800/);
  assert.match(renda!.texto, /16\.210/);
  const visiveis = c.notas.filter((n) => n.exposicao !== 'interno');
  for (const n of visiveis) {
    assert.equal(acharTermoReservado(c.produto.assuntosReservados, n.texto), null, `${n.titulo} cita termo reservado`);
  }
  for (const p of c.politicas) {
    if (p.textoCliente) assert.equal(acharTermoReservado(c.produto.assuntosReservados, p.textoCliente), null);
  }
});

test('o que o mapa deixou fora não aparece no catálogo', () => {
  const texto = JSON.stringify(JOY);
  assert.doesNotMatch(texto, /menor preço por m/i, 'comparação sem fonte');
  assert.doesNotMatch(texto, /antecip/i, 'histórico de antecipar obras');
  assert.doesNotMatch(texto, /13º|décimo terceiro/i, 'simulação de quitação');
  assert.doesNotMatch(texto, /segurei|manter as condições/i, 'urgência');
  assert.doesNotMatch(texto, /\(11\) 9/, 'telefone do ponto focal');
});
