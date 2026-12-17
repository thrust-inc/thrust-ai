import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Pendencia } from '@thrust/domain';
import { itemDaFila } from '../../app/(painel)/atendimento/hoje/fila.ts';
import { passoDoLead } from '../../app/(painel)/atendimento/leads/passo.ts';
import { agruparPorDia } from '../../app/(painel)/atendimento/visitas/agenda.ts';

const AGORA = new Date('2026-12-17T14:00:00Z'); // 11:00 em São Paulo
const em = (h: number) => new Date(AGORA.getTime() + h * 3600_000);
const base = { conversaId: 'c1', lead: { id: 'l1', nome: 'Marina', telefone: '5511999990000' } };
const visita = { visitaId: 'v1', produto: 'Residencial Teste', fusoHorario: 'America/Sao_Paulo' };

test('cada pendência diz o que fazer, o prazo e para onde ir', () => {
  const item = (p: Pendencia) => {
    const { tempo, rotulo, titulo, urgente, href } = itemDaFila(p, AGORA);
    return [tempo, rotulo, titulo, urgente, href];
  };
  const conversa = '/atendimento/conversas/c1';
  assert.deepEqual(item({ ...base, tipo: 'responder', quando: em(-0.2), motivo: null, mensagem: 'oi' }), [
    '12 min',
    'esperando',
    'Responder Marina',
    true,
    conversa,
  ]);
  assert.deepEqual(item({ ...base, tipo: 'janela', quando: em(2) }), [
    '13:00',
    'a janela fecha',
    'Retomar com Marina',
    true,
    conversa,
  ]);
  assert.deepEqual(item({ ...base, ...visita, tipo: 'confirmar', quando: em(4) }), [
    '15:00',
    'visita hoje',
    'Confirmar a visita de Marina',
    false,
    conversa,
  ]);
  assert.deepEqual(item({ ...base, ...visita, tipo: 'confirmar', quando: em(23) }).slice(0, 2), [
    '10:00',
    'visita amanhã',
  ]);
  assert.deepEqual(item({ ...base, ...visita, tipo: 'resultado', quando: em(-20) }), [
    'Ontem',
    'visita às 15:00',
    'Dizer como foi a visita de Marina',
    false,
    '/atendimento/visitas',
  ]);
  assert.deepEqual(item({ ...base, tipo: 'parada', quando: em(-49) }).slice(0, 3), [
    '2 dias',
    'parada',
    'Retomar com Marina',
  ]);
  assert.deepEqual(item({ ...base, tipo: 'indicar', quando: em(-72), motivo: 'sem_produto' }).slice(0, 3), [
    '3 dias',
    'sem produto',
    'Ver o caso de Marina',
  ]);
});

test('o lead sem nome aparece pelo telefone', () => {
  const lead = { ...base.lead, nome: null };
  const { titulo } = itemDaFila({ ...base, lead, tipo: 'parada', quando: em(-49) }, AGORA);
  assert.equal(titulo, 'Retomar com +55 11 99999-0000');
});

test('o próximo passo do lead sai da etapa e de quem está com a conversa', () => {
  const l = {
    etapa: 'em_conversa' as const,
    status: 'ativa' as const,
    aguardandoResposta: false,
    avisosNaoVistos: 0,
    ultimaAtividade: em(-1),
    visita: null,
    motivoIndicacao: null,
  };
  const v = {
    dataHora: em(48),
    fusoHorario: visita.fusoHorario,
    status: 'agendada' as const,
    precisaDeResultado: false,
  };
  const texto = (p: Partial<Parameters<typeof passoDoLead>[0]>) => passoDoLead({ ...l, ...p }, AGORA);
  assert.deepEqual(texto({}), { texto: 'O agente está conversando', atencao: false });
  assert.deepEqual(texto({ status: 'com_humano' }), { texto: 'A equipe está conversando', atencao: false });
  assert.deepEqual(texto({ etapa: 'com_visita', visita: v, status: 'com_humano', aguardandoResposta: true }), {
    texto: 'Responder: espera há 1 h',
    atencao: true,
  });
  assert.deepEqual(texto({ etapa: 'com_visita', visita: v }), { texto: 'Visita sáb., 19/12 · 11:00', atencao: false });
  assert.deepEqual(texto({ etapa: 'com_visita', visita: { ...v, dataHora: em(-20), precisaDeResultado: true } }), {
    texto: 'Dizer como foi a visita',
    atencao: true,
  });
  assert.deepEqual(texto({ etapa: 'sem_visita' }), { texto: 'O agente busca marcar a visita', atencao: false });
  assert.deepEqual(texto({ etapa: 'sem_visita', status: 'com_humano' }), { texto: 'Marcar a visita', atencao: true });
  assert.deepEqual(texto({ etapa: 'para_indicar', motivoIndicacao: 'pediu_outro_produto' }), {
    texto: 'Pediu outras opções',
    atencao: true,
  });
});

test('as visitas ficam em grupos por dia, no fuso de cada produto, com hoje e amanhã pelo nome', () => {
  const v = (id: string, dataHora: Date) => ({ id, dataHora, fusoHorario: visita.fusoHorario });
  const grupos = agruparPorDia([v('a', em(4)), v('b', em(6)), v('c', em(23)), v('d', em(48))], AGORA);
  assert.deepEqual(
    grupos.map((g) => [g.titulo, g.visitas.map((x) => x.id)]),
    [
      ['Hoje, 17 de dezembro', ['a', 'b']],
      ['Amanhã, 18 de dezembro', ['c']],
      ['Sábado, 19 de dezembro', ['d']],
    ],
  );
});
