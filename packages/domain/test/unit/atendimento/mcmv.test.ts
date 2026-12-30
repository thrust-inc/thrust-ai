// A definição do MCMV, como está no repositório: o que o plano decidiu precisa estar nela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularAndamento,
  informouRenda,
  lerModelosDeAtendimento,
  pastaDosModelos,
  resolverDefinicao,
  validarTextoDoModelo,
} from '../../../src/index.ts';

const modelos = lerModelosDeAtendimento(pastaDosModelos());
const mcmv = modelos.get('mcmv')!;
const FAIXAS = [
  { codigo: 'ate_2500', rotuloCliente: 'Até R$ 2.500', deSm: null, ateSm: null },
  {
    codigo: 'acima_9000',
    rotuloCliente: 'Acima de R$ 9.000',
    deSm: null,
    ateSm: null,
    levaAoEspecialista: true as const,
  },
];
const d = resolverDefinicao(mcmv.definicao, { faixasRenda: FAIXAS });
const andamento = (respostas: Record<string, string>) => calcularAndamento(d, respostas);
const COMPLETO = { nome: 'Ana', moradia: 'aluguel', compra: 'com_alguem', renda: 'ate_2500', imovel_subsidio: 'nao' };

test('a pasta de modelos do repositório é lida, e o MCMV está nela', () => {
  assert.ok(mcmv);
  assert.match(mcmv.versao, /^mcmv@[0-9a-f]{7}$/);
});

test('a ordem é a do blueprint: nome, moradia, quem compra, renda, imóvel ou subsídio, dúvida, convite, dia', () => {
  assert.deepEqual(
    d.objetivos.map((o) => o.chave),
    ['nome', 'moradia', 'compra', 'renda', 'imovel_subsidio', 'primeira_duvida', 'convite', 'dia_periodo'],
  );
  assert.equal(andamento({}).objetivoDaVez?.chave, 'nome');
  assert.equal(andamento({ nome: 'Ana', renda: 'ate_2500' }).objetivoDaVez?.chave, 'moradia');
});

test('as faixas de renda vêm do produto, e só a marcada leva ao especialista', () => {
  assert.equal(mcmv.definicao.objetivos.find((o) => o.chave === 'renda')!.opcoesDoProduto?.fonte, 'faixasRenda');
  assert.equal(andamento({ ...COMPLETO, renda: 'acima_9000' }).passagem?.motivo, 'renda_acima_do_teto');
  assert.equal(andamento(COMPLETO).passagem, null);
});

test('casa própria e imóvel ou subsídio anterior levam ao especialista, sem qualificar', () => {
  assert.equal(andamento({ nome: 'Ana', moradia: 'propria' }).passagem?.motivo, 'imovel_proprio');
  for (const valor of ['sim', 'nao_sei']) {
    const a = andamento({ ...COMPLETO, imovel_subsidio: valor });
    assert.equal(a.passagem?.motivo, 'imovel_ou_subsidio');
    assert.equal(a.qualificado, false);
  }
});

test('qualificado é quem respondeu até imóvel ou subsídio sem resposta que leve ao especialista', () => {
  assert.equal(andamento({ ...COMPLETO, imovel_subsidio: undefined as never }).qualificado, false);
  assert.equal(andamento(COMPLETO).qualificado, true);
});

test('o convite só depois da renda e de imóvel ou subsídio, e o dia só depois do convite', () => {
  const travas = Object.fromEntries(d.travas.flatMap((t) => (t.alvo === 'objetivo' ? [[t.objetivo, t.depoisDe]] : [])));
  assert.deepEqual(travas, { convite: ['renda', 'imovel_subsidio'], dia_periodo: ['convite'] });
});

test('com tudo respondido, a conversa vai para o especialista confirmar o horário', () => {
  const a = andamento({
    ...COMPLETO,
    primeira_duvida: 'Valor da entrada',
    convite: 'fim_de_semana',
    dia_periodo: 'sábado de manhã',
  });
  assert.equal(a.passagem?.motivo, 'confirmar_horario');
});

test('as passagens por situação cobrem o que o plano lista', () => {
  const porSituacao = d.passagens.filter((p) => p.quando).map((p) => p.motivo);
  for (const motivo of [
    'prazo_entrega',
    'nome_negativado',
    'credito_recusado',
    'investidor',
    'pediu_pessoa',
    'reclamacao',
    'remarcar_visita',
  ]) {
    assert.ok(porSituacao.includes(motivo), motivo);
  }
});

test('o agente do MCMV não agenda, não envia mídia e não busca outros produtos', () => {
  assert.deepEqual(d.ferramentas, [
    'responder',
    'consultarProduto',
    'transferirParaHumano',
    'encerrarConversa',
    'registrarResultadoVisita',
  ]);
});

test('as falas de exemplo da própria definição passam pelos validadores dela', () => {
  const falas = [
    ...d.objetivos.map((o) => o.falaExemplo),
    ...d.passagens.map((p) => p.fala),
    ...d.orientacoes.map((o) => o.falaExemplo),
    ...d.lembretes.map((l) => l.falaExemplo),
  ].filter((f): f is string => f !== null);
  assert.ok(falas.length > 20);
  for (const fala of falas) assert.equal(validarTextoDoModelo(d.validadores, fala), null, fala);
  assert.deepEqual(d.validadores, { palavrasProibidas: ['aprovado', 'marcado'] });
});

test('o texto segue as decisões do plano: especialista e corretor, sem consultor, sem prazo e sem ônibus nas falas', () => {
  const falas = JSON.stringify([
    d.objetivos.map((o) => o.falaExemplo),
    d.passagens.map((p) => p.fala),
    d.orientacoes.map((o) => o.falaExemplo),
  ]);
  for (const termo of [/consultor/i, /5 minutos/i, /ônibus/i, /R\$ ?500/]) assert.doesNotMatch(falas, termo);
  assert.match(falas, /especialista aqui mesmo na conversa/);
});

// Etapa 4: a visita é do especialista, e a Laura fica com os lembretes e o pós-visita.
test('o lembrete da véspera diz como chegar e recomenda levar os documentos, e há o de 2 horas antes', () => {
  assert.deepEqual(
    d.lembretes.map((l) => l.quando),
    ['vespera', 'duas_horas_antes'],
  );
  assert.match(d.lembretes[0]!.orientacao, /documentos/);
  assert.match(d.lembretes[0]!.orientacao, /como chegar/);
});

test('o resumo para o corretor traz moradia, quem compra, renda, imóvel ou subsídio e a primeira dúvida', () => {
  assert.deepEqual(
    d.resumoDaVisita?.campos.map((c) => c.chave),
    ['moradia', 'compra', 'renda', 'trabalho', 'imovel_subsidio', 'primeira_duvida'],
  );
  assert.match(d.resumoDaVisita!.objetivoDaVisita, /análise de crédito/);
});

test('quem confirma o horário é o especialista, com o convite e o dia que o lead respondeu', () => {
  assert.deepEqual(d.agendamento, { passagem: 'confirmar_horario', preferencia: ['convite', 'dia_periodo'] });
});

test('depois de uma visita cancelada, quem quer marcar de novo vai ao especialista pela passagem de remarcar', () => {
  const tudo = Object.fromEntries(d.objetivos.map((o) => [o.chave, o.opcoes[0]?.valor ?? 'sábado de manhã']));
  const a = calcularAndamento(d, tudo, { passagensFeitas: ['confirmar_horario'] });
  // O horário já foi pedido uma vez: a conversa não volta sozinha para o especialista.
  assert.equal(a.passagem, null);
  assert.ok(a.ferramentas.includes('transferirParaHumano'));
  assert.match(d.passagens.find((p) => p.motivo === 'remarcar_visita')!.quando!, /marcar de novo/);
});

test('quem chega pelo formulário ouve o resumo do que respondeu, e pré-aprovado não vira aprovação', () => {
  assert.match(d.formulario!.orientacao, /resum/i);
  assert.match(d.formulario!.orientacao, /bom começo/);
});

test('a renda está informada quando o objetivo das faixas de renda do produto foi respondido', () => {
  assert.equal(informouRenda(d, {}), false);
  assert.equal(informouRenda(d, { nome: 'Ana', moradia: 'aluguel' }), false);
  assert.equal(informouRenda(d, { renda: FAIXAS[0]!.codigo }), true);
});
