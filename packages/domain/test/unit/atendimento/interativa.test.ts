import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  lerOpcoesEnviadas,
  avaliarRegistro,
  idDaOpcao,
  lerDefinicaoModelo,
  lerIdDaOpcao,
  montarOpcoes,
  resolverDefinicao,
  ErroDefinicaoModelo,
} from '../../../src/index.ts';

const TESTE = JSON.parse(readFileSync(new URL('./modelos/teste.json', import.meta.url), 'utf8'));
const definicao = lerDefinicaoModelo(TESTE);
const objetivo = (chave: string) => definicao.objetivos.find((o) => o.chave === chave)!;
const comOpcoes = (rotulos: string[]) => ({
  ...objetivo('renda'),
  opcoes: rotulos.map((rotulo, i) => ({ valor: `v${i}`, rotulo, passagem: null })),
});

test('até 3 opções de até 20 caracteres saem como botões, com o objetivo e o valor no id', () => {
  assert.deepEqual(montarOpcoes(objetivo('moradia')), {
    ok: true,
    opcoes: {
      objetivo: 'moradia',
      formato: 'botoes',
      itens: [
        { id: 'moradia:aluguel', rotulo: 'Moro de aluguel' },
        { id: 'moradia:familia', rotulo: 'Moro com a família' },
        { id: 'moradia:propria', rotulo: 'Moro em casa própria' },
      ],
    },
  });
});

test('mais de 3 opções, ou rótulo acima de 20 caracteres, saem como lista', () => {
  const cinco = montarOpcoes(comOpcoes(['Até R$ 2.500', 'De R$ 2.500 a R$ 4.000', 'De R$ 4.000 a R$ 6.000', 'D', 'E']));
  assert.ok(cinco.ok);
  assert.equal(cinco.opcoes.formato, 'lista');
  assert.equal(cinco.opcoes.itens.length, 5);
  const longo = montarOpcoes(comOpcoes(['Sim', 'De R$ 2.500 a R$ 4.000']));
  assert.ok(longo.ok && longo.opcoes.formato === 'lista');
});

test('o que não cabe nem em lista não vira mensagem com opções: o agente pergunta em texto', () => {
  const muitas = montarOpcoes(comOpcoes(Array.from({ length: 11 }, (_, i) => `Opção ${i}`)));
  assert.ok(!muitas.ok);
  assert.match(muitas.motivo, /até 10/);
  const comprido = montarOpcoes(comOpcoes(['Um rótulo com mais de vinte e quatro']));
  assert.ok(!comprido.ok);
  assert.match(comprido.motivo, /24 caracteres/);
  const livre = montarOpcoes(objetivo('nome'));
  assert.ok(!livre.ok);
  assert.match(livre.motivo, /não tem opções/);
});

test('o id da opção leva o objetivo e o valor, e id de outra origem não é lido', () => {
  assert.equal(idDaOpcao('renda', 'ate_4000'), 'renda:ate_4000');
  assert.deepEqual(lerIdDaOpcao('renda:ate_4000'), { chave: 'renda', valor: 'ate_4000' });
  for (const id of ['', 'renda', 'Quero um horário', 'a:b:c']) assert.equal(lerIdDaOpcao(id), null, id);
});

test('a definição recusa opções que não cabem no WhatsApp: mais de 10 ou rótulo acima de 24 caracteres', () => {
  const a = structuredClone(TESTE);
  a.objetivos[1].opcoes[0].rotulo = 'Moro de aluguel há muitos anos já';
  a.objetivos[2].opcoes = Array.from({ length: 11 }, (_, i) => ({ valor: `v${i}`, rotulo: `Faixa ${i}` }));
  assert.throws(
    () => lerDefinicaoModelo(a),
    (e: unknown) =>
      e instanceof ErroDefinicaoModelo &&
      e.problemas.includes('objetivos[1].opcoes[0].rotulo: até 24 caracteres, o limite do item de lista do WhatsApp') &&
      e.problemas.includes('objetivos[2].opcoes: até 10, o limite da lista do WhatsApp'),
  );
});

test('o objetivo pode aceitar resposta fora das opções: o valor livre é registrado como veio', () => {
  const a = structuredClone(TESTE);
  a.objetivos[2].aceitaOutraResposta = true;
  const d = lerDefinicaoModelo(a);
  assert.equal(d.objetivos[2]!.aceitaOutraResposta, true);
  assert.equal(d.objetivos[1]!.aceitaOutraResposta, false);
  assert.deepEqual(avaliarRegistro(d, {}, { chave: 'renda', valor: 'não quis dizer' }), {
    ok: true,
    valor: 'não quis dizer',
  });
  assert.equal(avaliarRegistro(d, {}, { chave: 'moradia', valor: 'hotel' }).ok, false);
});

test('as opções podem ser as dúvidas frequentes do produto, pelo rótulo do botão', () => {
  const a = structuredClone(TESTE);
  delete a.objetivos[3].opcoes;
  a.objetivos[3].opcoesDoProduto = { fonte: 'duvidasFrequentes' };
  a.objetivos[3].aceitaOutraResposta = true;
  const d = resolverDefinicao(lerDefinicaoModelo(a), {
    faixasRenda: [],
    duvidasFrequentes: [
      { tema: 'entrada', rotulo: 'Valor da entrada' },
      { tema: 'fgts', rotulo: 'Usar o FGTS' },
    ],
  });
  assert.deepEqual(d.objetivos[3]!.opcoes, [
    { valor: 'entrada', rotulo: 'Valor da entrada', passagem: null },
    { valor: 'fgts', rotulo: 'Usar o FGTS', passagem: null },
  ]);
  // Produto sem dúvida marcada: o objetivo fica de resposta livre, e não é erro.
  const sem = resolverDefinicao(lerDefinicaoModelo(a), { faixasRenda: [], duvidasFrequentes: [] });
  assert.deepEqual(sem.objetivos[3]!.opcoes, []);
});

test('as opções gravadas na mensagem são lidas de volta, e o que não tem a forma delas vira nulo', () => {
  const opcoes = {
    objetivo: 'moradia',
    formato: 'botoes',
    itens: [{ id: 'moradia:aluguel', rotulo: 'Moro de aluguel' }],
  };
  assert.deepEqual(lerOpcoesEnviadas(opcoes), opcoes);
  assert.equal(lerOpcoesEnviadas(null), null);
  assert.equal(lerOpcoesEnviadas({ ...opcoes, formato: 'carrossel' }), null);
  assert.equal(lerOpcoesEnviadas({ ...opcoes, itens: [] }), null);
  assert.equal(lerOpcoesEnviadas({ ...opcoes, itens: [{ id: 'moradia:aluguel' }] }), null);
});
