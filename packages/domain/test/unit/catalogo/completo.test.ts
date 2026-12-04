import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerArquivoProduto, avaliarProdutoCompleto } from '../../../src/index.ts';

const arquivo = (nome: string) =>
  JSON.parse(readFileSync(new URL(`../../../catalogo/${nome}`, import.meta.url), 'utf8'));
const AURORA = arquivo('ficticio-jardim-aurora.json');

test('os dois produtos fictícios estão completos', () => {
  for (const nome of ['ficticio-jardim-aurora.json', 'ficticio-mirante-do-rio.json']) {
    const r = avaliarProdutoCompleto(lerArquivoProduto(arquivo(nome)));
    assert.deepEqual(r.faltando, [], nome);
    assert.equal(r.completo, true, nome);
  }
});

test('o Torre Bela Vista está completo com o preço "a partir de"', () => {
  const r = avaliarProdutoCompleto(lerArquivoProduto(arquivo('torre-bela-vista.json')));
  assert.deepEqual(r.faltando, []);
  assert.equal(r.completo, true);
});

test('cada item da lista bloqueia sozinho', () => {
  const casos: [string, (a: ReturnType<typeof structuredClone<typeof AURORA>>) => void][] = [
    ['endereço', (a) => delete a.produto.endereco.logradouro],
    ['cidade', (a) => delete a.produto.endereco.cidade],
    ['UF', (a) => delete a.produto.endereco.uf],
    [
      'tipologia',
      (a) => {
        a.produto.tipologias = [];
        for (const p of a.personas) p.tipologiasFoco = [];
      },
    ],
    [
      'categoria de unidade',
      (a) => {
        a.produto.categoriasUnidade = [];
        for (const p of a.personas) p.categoriasElegiveis = [];
      },
    ],
    ['usos permitidos', (a) => (a.produto.categoriasUnidade[1].usosPermitidos = [])],
    ['"prefiro não informar"', (a) => a.produto.faixasRenda.pop()],
    ['critérios de qualificação', (a) => (a.produto.criteriosQualificacao.obrigatorios = [])],
    ['janela de visita', (a) => (a.produto.janelaVisitas.diasSemana = [])],
    ['formato de atendimento', (a) => (a.produto.formatosAtendimento = [])],
    ['preço "a partir de"', (a) => (a.produto.precoAPartirDe.valor = null)],
  ];
  for (const [item, estragar] of casos) {
    const a = structuredClone(AURORA);
    estragar(a);
    const r = avaliarProdutoCompleto(lerArquivoProduto(a));
    assert.equal(r.completo, false, item);
    assert.ok(
      r.faltando.some((f) => f.includes(item)),
      `${item}: ${r.faltando.join('; ')}`,
    );
  }
});

test('o que não bloqueia vira aviso: política, objeção e fato sem resposta, rótulo do atendente', () => {
  const r = avaliarProdutoCompleto(lerArquivoProduto(arquivo('torre-bela-vista.json')));
  const avisos = r.avisos.join('\n');
  assert.match(avisos, /política permuta sem resposta/);
  assert.doesNotMatch(avisos, /composicao_renda/, 'a AAM aceita compor renda');

  const semComposicao = arquivo('torre-bela-vista.json');
  semComposicao.produto.politicas.composicaoRenda = { aceita: null, maximoPessoas: null };
  delete semComposicao.produto.politicas.composicaoRenda.textoCliente;
  assert.match(
    avaliarProdutoCompleto(lerArquivoProduto(semComposicao)).avisos.join('\n'),
    /persona casal: a instrução de composicao_renda depende de uma política sem resposta/,
  );

  const a = structuredClone(AURORA);
  a.produto.objecoes.push({ tema: 'acessibilidade' });
  a.produto.fatos.push({ id: 'portaria_24h', tema: 'seguranca' });
  delete a.produto.rotuloAtendente;
  const avisosAurora = avaliarProdutoCompleto(lerArquivoProduto(a)).avisos.join('\n');
  assert.match(avisosAurora, /objeção acessibilidade sem resposta/);
  assert.match(avisosAurora, /fato portaria_24h sem texto/);
  assert.match(avisosAurora, /rótulo do atendente/);
});
