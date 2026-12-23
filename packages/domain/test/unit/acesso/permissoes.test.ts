import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERMISSOES,
  PERMISSOES_DE_PLATAFORMA,
  PERMISSOES_DE_TENANT,
  permissoesDoTipo,
  permissoesEfetivas,
} from '../../../src/index.ts';

test('o catálogo separa as permissões de tenant das de plataforma, sem repetição', () => {
  assert.deepEqual([...PERMISSOES].sort(), [...PERMISSOES_DE_TENANT, ...PERMISSOES_DE_PLATAFORMA].sort());
  assert.equal(new Set(PERMISSOES).size, PERMISSOES.length);
  assert.ok(PERMISSOES_DE_TENANT.includes('usuarios.gerir') && PERMISSOES_DE_TENANT.includes('papeis.gerir'));
  // Gerir atendimento é ver a aba Modelos e editar as retomadas: conduta da equipe da plataforma.
  assert.deepEqual([...PERMISSOES_DE_PLATAFORMA], ['tenants.gerir', 'atendimento.gerir']);
});

test('só o tenant da plataforma alcança as permissões de plataforma', () => {
  assert.deepEqual([...permissoesDoTipo('plataforma')].sort(), [...PERMISSOES].sort());
  for (const tipo of ['incorporadora', 'imobiliaria', 'corretor'] as const) {
    assert.deepEqual([...permissoesDoTipo(tipo)].sort(), [...PERMISSOES_DE_TENANT].sort());
  }
});

test('o papel administrador tem todas as permissões do escopo do tenant, sem depender das linhas', () => {
  assert.deepEqual(
    permissoesEfetivas({ administrador: true, chaves: [] }, 'imobiliaria'),
    [...PERMISSOES_DE_TENANT].sort(),
  );
  assert.deepEqual(permissoesEfetivas({ administrador: true, chaves: [] }, 'plataforma'), [...PERMISSOES].sort());
});

test('o papel comum tem só as chaves dele que cabem no escopo do tenant', () => {
  const chaves = ['tenants.gerir', 'usuarios.gerir', 'alertas.ver', 'inventada.chave'];
  assert.deepEqual(permissoesEfetivas({ administrador: false, chaves }, 'imobiliaria'), [
    'alertas.ver',
    'usuarios.gerir',
  ]);
  assert.deepEqual(permissoesEfetivas({ administrador: false, chaves }, 'plataforma'), [
    'alertas.ver',
    'tenants.gerir',
    'usuarios.gerir',
  ]);
});
