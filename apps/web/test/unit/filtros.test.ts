import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILTROS, passa } from '../../app/(painel)/atendimento/leads/filtros.ts';

const lead = { etapa: 'em_conversa' as const, qualificado: false, comEquipe: false, passo: { atencao: false } };
const emQuais = (l: Parameters<typeof passa>[0]) => FILTROS.map((f) => f.id).filter((f) => passa(l, f));

test('o qualificado que espera o horário com a equipe aparece em Qualificado e em Com especialista', () => {
  assert.deepEqual(emQuais({ etapa: 'qualificado', qualificado: true, comEquipe: true, passo: { atencao: true } }), [
    'todos',
    'equipe',
    'qualificado',
    'com_especialista',
  ]);
});

test('Qualificado mostra os qualificados com e sem visita, e Com especialista, toda conversa com a equipe', () => {
  assert.deepEqual(emQuais({ ...lead, etapa: 'com_visita', qualificado: true }), [
    'todos',
    'qualificado',
    'com_visita',
  ]);
  assert.deepEqual(emQuais({ ...lead, etapa: 'visitou', qualificado: true }), ['todos', 'qualificado', 'visitou']);
  assert.deepEqual(emQuais({ ...lead, etapa: 'com_visita', comEquipe: true }), [
    'todos',
    'com_especialista',
    'com_visita',
  ]);
  assert.deepEqual(emQuais({ ...lead, etapa: 'com_especialista', comEquipe: true }), ['todos', 'com_especialista']);
  // Devolvido ao agente: sai de Com especialista.
  assert.deepEqual(emQuais(lead), ['todos', 'em_conversa']);
});
