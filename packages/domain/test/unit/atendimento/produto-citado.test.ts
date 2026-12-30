// O produto que o lead cita pelo nome, lido por regra contra os nomes que o catálogo aceita.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ErroArquivoProduto, lerArquivoProduto, produtosCitados } from '../../../src/index.ts';

const PRODUTOS = [
  { id: 'joy', nomesAceitos: ['Joy Lapa', 'Joy da Lapa'] },
  { id: 'torre', nomesAceitos: ['Torre São João'] },
];
const ler = (texto: string, produtos = PRODUTOS) => produtosCitados(texto, produtos).map((c) => c.produtoId);

test('caixa, acento, espaço e pontuação não impedem a leitura', () => {
  for (const texto of [
    'quero saber do Joy Lapa',
    'JOY   LAPA?',
    'oi!joy-lapa, por favor',
    'tem unidade no "Joy da Lapa"?',
  ]) {
    assert.deepEqual(ler(texto), ['joy'], texto);
  }
  assert.deepEqual(ler('a torre sao joao ainda tem?'), ['torre']);
  assert.deepEqual(ler('Torre São João'.normalize('NFD')), ['torre']);
});

test('só vale o nome inteiro: o bairro ou parte de outra palavra não é o produto', () => {
  for (const texto of ['procuro algo na Lapa', 'enjoy lapa', 'joy lapinha', 'oi', '']) {
    assert.deepEqual(ler(texto), [], texto);
  }
});

test('o mesmo produto citado duas vezes conta uma, e dois produtos saem os dois', () => {
  assert.deepEqual(ler('Joy Lapa, o Joy da Lapa mesmo'), ['joy']);
  assert.deepEqual(ler('Joy Lapa ou Torre São João?').sort(), ['joy', 'torre']);
});

test('o nome mais longo vale sobre o que está dentro dele, e o nome repetido entre produtos cita os dois', () => {
  const curto = [...PRODUTOS, { id: 'curto', nomesAceitos: ['Joy'] }];
  assert.deepEqual(ler('quero o Joy Lapa', curto), ['joy']);
  assert.deepEqual(ler('quero o Joy', curto), ['curto']);
  assert.deepEqual(ler('o Joy Lapa ou o Joy?', curto).sort(), ['curto', 'joy']);
  const igual = [...PRODUTOS, { id: 'outro', nomesAceitos: ['joy lapa'] }];
  assert.deepEqual(ler('quero o Joy Lapa', igual).sort(), ['joy', 'outro']);
});

const arquivo = (nome: string) =>
  JSON.parse(readFileSync(new URL(`../../../catalogo/${nome}.json`, import.meta.url), 'utf8'));

test('os nomes aceitos vêm do catálogo: opcionais, sem vazio e sem repetição', () => {
  const a = arquivo('joy-lapa');
  assert.ok(lerArquivoProduto(a).produto.nomesAceitos.includes('Joy Lapa'));
  a.produto.nomesAceitos = ['Joy Lapa', 'JOY  LAPA', ' - '];
  assert.throws(
    () => lerArquivoProduto(a),
    (e: unknown) => {
      assert.ok(e instanceof ErroArquivoProduto);
      const p = e.problemas.join('\n');
      assert.match(p, /nomesAceitos\[1\].*repetido/);
      assert.match(p, /nomesAceitos\[2\]/);
      return true;
    },
  );
  delete a.produto.nomesAceitos;
  assert.deepEqual(lerArquivoProduto(a).produto.nomesAceitos, []);
});

test('os produtos do repositório são reconhecidos pelo próprio nome', () => {
  const produtos = ['joy-lapa', 'torre-bela-vista'].map((id) => ({
    id,
    nomesAceitos: lerArquivoProduto(arquivo(id)).produto.nomesAceitos,
  }));
  assert.deepEqual(ler('Olá! Quero saber mais sobre o Joy Lapa', produtos), ['joy-lapa']);
  assert.deepEqual(ler('e o torre bela vista?', produtos), ['torre-bela-vista']);
  assert.deepEqual(ler('procuro na Lapa ou na Bela Vista', produtos), []);
});
