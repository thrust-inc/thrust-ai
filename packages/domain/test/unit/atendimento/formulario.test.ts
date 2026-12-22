// A mensagem pronta de um formulário, reconhecida por regra: o texto do produto no começo e no
// fim, e no meio as respostas, na ordem do formulário.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { citaFormulario, lerArquivoProduto, lerMensagemDeFormulario, ErroArquivoProduto } from '../../../src/index.ts';

const JOY = JSON.parse(readFileSync(new URL('../../../catalogo/joy-lapa.json', import.meta.url), 'utf8'));
const { formularios } = lerArquivoProduto(JOY).produto;
const ler = (texto: string) => lerMensagemDeFormulario(texto, formularios);
const PRE =
  'Oi! Respondi o formulário do Feirão Joy Lapa e meu resultado foi pré-aprovado. Moro de aluguel, vou comprar somando renda, renda de R$ 4.000 a R$ 6.000, PJ ou autônomo com comprovação. Quero agendar minha visita ao decorado!';
const NAO =
  'Oi! Respondi o formulário do Feirão da casa nova. Moro em casa própria, vou comprar sozinho(a), renda acima de R$ 9.000, CLT. Quero falar com um especialista sobre outras opções para o meu perfil.';

test('o quiz do Joy Lapa pré-aprovado vira as respostas dos objetivos e a anotação do trabalho', () => {
  assert.deepEqual(ler(PRE), {
    formulario: 'quiz_joy_lapa',
    resultado: 'pre_aprovado',
    levaAoEspecialista: false,
    respostas: [
      { chave: 'moradia', valor: 'aluguel', anotacao: false },
      { chave: 'compra', valor: 'com_alguem', anotacao: false },
      { chave: 'renda', valor: 'de_4000_a_6000', anotacao: false },
      { chave: 'trabalho', valor: 'PJ ou autônomo com comprovação', anotacao: true },
    ],
  });
});

test('o não aprovado é reconhecido como o que leva ao especialista', () => {
  const lida = ler(NAO);
  assert.equal(lida?.resultado, 'nao_aprovado');
  assert.equal(lida?.levaAoEspecialista, true);
  assert.deepEqual(
    lida?.respostas.map((r) => r.valor),
    ['propria', 'sozinho', 'acima_9000', 'CLT'],
  );
});

test('todo trecho que o quiz pode mandar tem resposta no catálogo', () => {
  const moradias = ['Moro de aluguel', 'Moro com os pais ou parentes', 'Moro em casa própria'];
  const compras = ['vou comprar sozinho(a)', 'vou comprar somando renda'];
  const rendas = [
    'renda de até R$ 2.500',
    'renda de R$ 2.500 a R$ 4.000',
    'renda de R$ 4.000 a R$ 6.000',
    'renda de R$ 6.000 a R$ 9.000',
    'renda acima de R$ 9.000',
  ];
  const trabalhos = ['CLT', 'PJ ou autônomo com comprovação', 'renda informal'];
  for (const m of moradias) {
    for (const c of compras) {
      for (const r of rendas) {
        for (const t of trabalhos) {
          const texto = `Oi! Respondi o formulário do Feirão Joy Lapa e meu resultado foi pré-aprovado. ${m}, ${c}, ${r}, ${t}. Quero agendar minha visita ao decorado!`;
          assert.ok(ler(texto), texto);
        }
      }
    }
  }
});

test('espaço a mais, quebra de linha e caixa diferente não impedem a leitura', () => {
  assert.ok(ler(`  ${PRE.replace('pré-aprovado. ', 'pré-aprovado.\n').toUpperCase()}  `));
});

test('mensagem editada pelo lead, que não bate com o formulário, não é lida', () => {
  assert.equal(ler(PRE.replace('Moro de aluguel', 'Moro num sítio')), null);
  assert.equal(ler(PRE.replace(', PJ ou autônomo com comprovação', '')), null);
  assert.equal(ler(PRE.replace('Quero agendar minha visita ao decorado!', 'Quero saber o preço.')), null);
  assert.equal(ler('oi, quero saber do apartamento'), null);
  assert.equal(lerMensagemDeFormulario(PRE, []), null);
});

test('a mensagem que fala de um formulário é percebida, mesmo sem ser lida', () => {
  assert.equal(citaFormulario('Oi! Respondi o formulário do Feirão de outono. Quero saber mais.'), true);
  assert.equal(citaFormulario('oi, quero saber do apartamento'), false);
});

test('o arquivo recusa formulário sem mensagem, sem respostas ou com trecho repetido', () => {
  const a = structuredClone(JOY);
  a.produto.formularios[0].mensagens = [];
  a.produto.formularios[0].respostas[0].trechos.push({ texto: 'Moro de aluguel', valor: 'aluguel' });
  a.produto.formularios[0].respostas[1] = { trechos: [] };
  try {
    lerArquivoProduto(a);
    assert.fail('deveria recusar');
  } catch (erro) {
    assert.ok(erro instanceof ErroArquivoProduto);
    const p = erro.problemas.join('\n');
    assert.match(p, /formularios\[0\]\.mensagens/);
    assert.match(p, /"Moro de aluguel" repetido/);
    assert.match(p, /formularios\[0\]\.respostas\[1\].*objetivo ou anotacao/);
  }
});

test('produto sem formulário fica com a lista vazia', () => {
  const a = structuredClone(JOY);
  delete a.produto.formularios;
  assert.deepEqual(lerArquivoProduto(a).produto.formularios, []);
});
