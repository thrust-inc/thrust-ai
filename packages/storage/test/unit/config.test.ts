import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerConfigSpaces } from '../../src/config.ts';

const SPACES = {
  SPACES_ENDPOINT: 'https://nyc3.digitaloceanspaces.com',
  SPACES_BUCKET: 'thrust-midias',
  SPACES_KEY: 'chave',
  SPACES_SECRET: 'segredo',
};

test('sem SPACES_PREFIXO, a configuração não traz prefixo', () => {
  assert.equal(lerConfigSpaces(SPACES)?.prefixo, undefined);
  assert.equal(lerConfigSpaces({ ...SPACES, SPACES_PREFIXO: '' })?.prefixo, undefined);
});

test('o SPACES_PREFIXO vira uma pasta, com uma barra só no fim', () => {
  assert.equal(lerConfigSpaces({ ...SPACES, SPACES_PREFIXO: 'preview' })?.prefixo, 'preview/');
  assert.equal(lerConfigSpaces({ ...SPACES, SPACES_PREFIXO: '/preview/' })?.prefixo, 'preview/');
  assert.equal(lerConfigSpaces({ ...SPACES, SPACES_PREFIXO: 'preview/pr' })?.prefixo, 'preview/pr/');
});

test('um SPACES_PREFIXO só de barras não sobe: o arquivo iria para a raiz do bucket', () => {
  assert.throws(() => lerConfigSpaces({ ...SPACES, SPACES_PREFIXO: '/' }), /SPACES_PREFIXO/);
});
