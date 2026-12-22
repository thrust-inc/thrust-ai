// O arquivo do Joy Lapa: lido, completo e com o que o mapa de ingestão decidiu para o produto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  acharTermoReservado,
  avaliarProdutoCompleto,
  lerArquivoProduto,
  lerModelosDeAtendimento,
  montarOpcoes,
  pastaDosModelos,
  resolverDefinicao,
} from '../../../src/index.ts';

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

test('toda unidade é de faixa de renda e só para moradia', () => {
  assert.deepEqual(
    c.categorias.map((x) => [x.codigo, x.tetoRendaSm, x.usosPermitidos]),
    [
      ['HIS-1', 3, ['moradia']],
      ['HIS-2', 6, ['moradia']],
      ['HMP', 10, ['moradia']],
    ],
  );
  assert.ok(c.tipologias.every((t) => t.categoria && t.precoMin));
});

test('nenhum texto que vai ao lead cita termo reservado', () => {
  const visiveis = c.notas.filter((n) => n.exposicao !== 'interno');
  for (const n of visiveis) {
    assert.equal(acharTermoReservado(c.produto.assuntosReservados, n.texto), null, `${n.titulo} cita termo reservado`);
  }
  for (const p of c.politicas) {
    if (p.textoCliente) assert.equal(acharTermoReservado(c.produto.assuntosReservados, p.textoCliente), null);
  }
});

// Plano dos modelos de atendimento, decisões do Joy Lapa.
test('o Joy Lapa é atendido pelo modelo MCMV, e o nome do programa não é mais assunto reservado', () => {
  assert.equal(c.produto.modeloAtendimento, 'mcmv');
  assert.ok(lerModelosDeAtendimento(pastaDosModelos()).has('mcmv'));
  for (const termo of ['MCMV', 'Minha Casa Minha Vida', 'Minha Casa, Minha Vida']) {
    assert.equal(acharTermoReservado(c.produto.assuntosReservados, `O Joy Lapa é pelo ${termo}.`), null, termo);
  }
  assert.notEqual(acharTermoReservado(c.produto.assuntosReservados, 'É uma unidade HIS-2.'), null);
});

test('as faixas de renda são as do quiz, em reais, e só a de acima de R$ 9.000 leva ao especialista', () => {
  assert.deepEqual(
    c.produto.faixasRenda.map((f) => [f.codigo, f.rotuloCliente, f.deReais, f.ateReais, f.levaAoEspecialista ?? false]),
    [
      ['ate_2500', 'Até R$ 2.500', 0, 2500, false],
      ['de_2500_a_4000', 'De R$ 2.500 a R$ 4.000', 2500, 4000, false],
      ['de_4000_a_6000', 'De R$ 4.000 a R$ 6.000', 4000, 6000, false],
      ['de_6000_a_9000', 'De R$ 6.000 a R$ 9.000', 6000, 9000, false],
      ['acima_9000', 'Acima de R$ 9.000', 9000, null, true],
    ],
  );
  // A definição do MCMV resolve para o produto com essas faixas.
  const mcmv = lerModelosDeAtendimento(pastaDosModelos()).get('mcmv')!;
  const renda = resolverDefinicao(mcmv.definicao, c.produto).objetivos.find((o) => o.chave === 'renda')!;
  assert.deepEqual(
    renda.opcoes.filter((o) => o.passagem).map((o) => [o.valor, o.passagem]),
    [['acima_9000', 'renda_acima_do_teto']],
  );
});

test('o catálogo não diz mais a renda mínima nem o teto antigo, nem que a pessoa está fora', () => {
  const texto = JSON.stringify(c.notas.filter((n) => n.exposicao !== 'interno').map((n) => n.texto));
  assert.doesNotMatch(texto, /3\.800|16\.210/);
  assert.doesNotMatch(texto, /não se encaixam/);
  assert.ok(!c.notas.some((n) => n.tipo === 'objecao' && ['renda_acima_do_teto', 'imovel_proprio'].includes(n.tema!)));
});

test('quem atende na visita é o corretor: o especialista é quem atende na conversa', () => {
  assert.equal(c.produto.rotuloAtendente, 'corretor');
  const texto = JSON.stringify(c.notas.filter((n) => n.exposicao !== 'interno').map((n) => n.texto));
  assert.doesNotMatch(texto, /especialista/i);
});

test('as três dúvidas frequentes aprovadas são oferecidas no convite, com rótulo de botão e limite', () => {
  const duvidas = c.notas.filter((n) => n.oferecerNoConvite);
  assert.deepEqual(
    duvidas.map((n) => [n.tema, n.rotuloBotao]),
    [
      ['entrada', 'Valor da entrada'],
      ['fgts', 'Usar o FGTS'],
      ['parcela_obra', 'Parcela na obra'],
    ],
  );
  for (const n of duvidas) assert.ok(n.texto && n.naoDizer && n.quandoOferecer, n.tema!);
  // A objeção de parcela virou a dúvida do valor da entrada: as duas eram o mesmo assunto.
  assert.ok(!c.notas.some((n) => n.tipo === 'objecao' && n.tema === 'parcela'));
  const entrada = duvidas[0]!.texto;
  assert.match(entrada, /R\$ 229 mil/);
  assert.match(entrada, /80%/);
  assert.doesNotMatch(entrada, /R\$ 500/);
  assert.match(entrada, /o FGTS e o subsídio, para quem tem direito, podem diminuir bastante essa entrada/);
  // Decisão de 22/12/2026: nenhum texto ao lead cita percentual de entrada.
  const textos = JSON.stringify(c.notas.filter((n) => n.exposicao !== 'interno').map((n) => n.texto));
  assert.doesNotMatch(textos, /20 ?%/);
});

test('os pontos de referência do plano estão no catálogo, com o endereço', () => {
  const pontos = c.notas.filter((n) => n.tipo === 'fato' && n.tema === 'localizacao').map((n) => n.texto);
  for (const esperado of [
    'Mercado Municipal da Lapa, R. Herbart, 47, Lapa.',
    'Sonda Supermercados, Vila Romana, R. Guaicurus, 1469, Lapa.',
    'Carrefour Express, Rua Werner Von Siemens, Lapa de Baixo.',
    'Mercado Extra, Av. Gen. Edgar Facó, Vila Arcadia.',
    'Senac Lapa Scipião, R. Cipião, 67, Vila Romana.',
    'Estação Água Branca da CPTM, Av. Santa Marina, 372-402, Água Branca, cerca de 15 minutos a pé.',
    'Estação Santa Marina do metrô, Av. Santa Marina, 1158, Água Branca, cerca de 8 minutos a pé.',
  ]) {
    assert.ok(pontos.includes(esperado), `${esperado}\n${pontos.join('\n')}`);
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

// Etapa 3: as perguntas com opções saem em botões ou lista.
test('no Joy Lapa, a renda sai como lista, as dúvidas frequentes em três botões, e as outras perguntas em botões', () => {
  const mcmv = lerModelosDeAtendimento(pastaDosModelos()).get('mcmv')!;
  const duvidasFrequentes = c.notas
    .filter((n) => n.oferecerNoConvite)
    .map((n) => ({ tema: n.tema!, rotulo: n.rotuloBotao! }));
  const d = resolverDefinicao(mcmv.definicao, { faixasRenda: c.produto.faixasRenda, duvidasFrequentes });
  const formato = (chave: string) => {
    const r = montarOpcoes(d.objetivos.find((o) => o.chave === chave)!);
    return r.ok ? [r.opcoes.formato, r.opcoes.itens.length] : r.motivo;
  };
  assert.deepEqual(formato('renda'), ['lista', 5]);
  assert.deepEqual(formato('primeira_duvida'), ['botoes', 3]);
  for (const chave of ['moradia', 'compra', 'imovel_subsidio', 'convite']) {
    assert.equal(formato(chave)[0], 'botoes', chave);
  }
  const renda = montarOpcoes(d.objetivos.find((o) => o.chave === 'renda')!);
  assert.ok(renda.ok);
  assert.deepEqual(renda.opcoes.itens[1], { id: 'renda:de_2500_a_4000', rotulo: 'De R$ 2.500 a R$ 4.000' });
});
