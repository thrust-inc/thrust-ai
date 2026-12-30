// O resumo da visita para o corretor: montado das respostas da conversa, sem passar pelo modelo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lerDefinicaoModelo, montarResumoDaVisita } from '../../../src/index.ts';

const TESTE = JSON.parse(readFileSync(new URL('./modelos/teste.json', import.meta.url), 'utf8'));
const definicao = lerDefinicaoModelo({
  ...TESTE,
  resumoDaVisita: {
    ...TESTE.resumoDaVisita,
    campos: [...TESTE.resumoDaVisita.campos, { objetivo: 'convite', rotulo: 'Quando prefere ir' }],
  },
});

test('cada campo sai com o rótulo da opção escolhida, na ordem da definição', () => {
  const resumo = montarResumoDaVisita(definicao, {
    renda: 'ate_4000',
    moradia: 'aluguel',
    nome: 'Ana',
    trabalho: 'CLT',
  });
  assert.deepEqual(resumo, {
    linhas: [
      { rotulo: 'Moradia hoje', valor: 'Moro de aluguel' },
      { rotulo: 'Renda somada', valor: 'Até R$ 4.000' },
      // A anotação do formulário, que não é objetivo, sai como veio.
      { rotulo: 'Trabalho', valor: 'CLT' },
    ],
    objetivoDaVisita: 'Conhecer o apartamento e fazer a análise de crédito.',
  });
});

test('a resposta livre sai como o lead disse, e o que não foi respondido fica de fora', () => {
  const resumo = montarResumoDaVisita(definicao, { convite: 'sábado de manhã' });
  assert.deepEqual(resumo?.linhas, [{ rotulo: 'Quando prefere ir', valor: 'sábado de manhã' }]);
});

test('definição sem resumo da visita não tem o que montar', () => {
  const { resumoDaVisita: _, ...semResumo } = TESTE;
  assert.equal(montarResumoDaVisita(lerDefinicaoModelo(semResumo), { moradia: 'aluguel' }), null);
});
