import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerConfig } from '../../src/config.ts';

const BASE = { DATABASE_URL_DIRECT: 'postgres://x', OPENAI_API_KEY: 'sk-teste', OPENAI_MODEL: 'modelo-x' };

test('o worker não sobe sem OPENAI_API_KEY', () => {
  assert.throws(() => lerConfig({ ...BASE, OPENAI_API_KEY: undefined }), /OPENAI_API_KEY/);
  assert.throws(() => lerConfig({ ...BASE, OPENAI_API_KEY: '' }), /OPENAI_API_KEY/);
});

test('o worker não sobe sem OPENAI_MODEL', () => {
  assert.throws(() => lerConfig({ ...BASE, OPENAI_MODEL: undefined }), /OPENAI_MODEL/);
});

test('com a chave e o modelo, a configuração da OpenAI vem completa', () => {
  const config = lerConfig(BASE);
  assert.deepEqual(config.openai, {
    apiKey: 'sk-teste',
    modelo: 'modelo-x',
    modeloVisao: 'gpt-6-luna',
    modeloTranscricao: 'gpt-transcribe',
  });
});

const META = { META_ACCESS_TOKEN: 'token', META_PHONE_NUMBER_ID: '106540352242922', META_WABA_ID: '102290129340398' };

test('sem as variáveis da Meta, o worker sobe só com o simulador', () => {
  assert.equal(lerConfig(BASE).whatsapp, null);
  assert.equal(
    lerConfig({ ...BASE, META_ACCESS_TOKEN: '', META_PHONE_NUMBER_ID: '', META_WABA_ID: '' }).whatsapp,
    null,
  );
});

test('com o token, o phone number ID e o ID da WABA, o canal real fica configurado', () => {
  assert.deepEqual(lerConfig({ ...BASE, ...META }).whatsapp, {
    token: 'token',
    phoneNumberId: '106540352242922',
    wabaId: '102290129340398',
  });
});

test('com só parte das variáveis da Meta, o worker não sobe', () => {
  for (const falta of Object.keys(META)) {
    assert.throws(() => lerConfig({ ...BASE, ...META, [falta]: '' }), new RegExp(falta), falta);
  }
});

test('os modelos de visão e de transcrição vêm da configuração, quando definidos (A15)', () => {
  const config = lerConfig({ ...BASE, OPENAI_MODEL_VISAO: 'visao-x', OPENAI_MODEL_TRANSCRICAO: 'transcricao-x' });
  assert.equal(config.openai.modeloVisao, 'visao-x');
  assert.equal(config.openai.modeloTranscricao, 'transcricao-x');
});

const SPACES = {
  SPACES_ENDPOINT: 'https://nyc3.digitaloceanspaces.com',
  SPACES_BUCKET: 'thrust-staging-midias',
  SPACES_KEY: 'chave',
  SPACES_SECRET: 'segredo',
};

test('sem o Spaces, o worker sobe sem a leitura de mídia', () => {
  assert.equal(lerConfig(BASE).spaces, null);
  // O endpoint e o bucket vêm fixos no spec do app: sem a chave, o storage segue desligado.
  assert.equal(
    lerConfig({ ...BASE, SPACES_ENDPOINT: SPACES.SPACES_ENDPOINT, SPACES_BUCKET: SPACES.SPACES_BUCKET }).spaces,
    null,
  );
});

test('com o Spaces completo, o storage fica configurado; com a chave pela metade, o worker não sobe', () => {
  assert.deepEqual(lerConfig({ ...BASE, ...SPACES }).spaces, {
    endpoint: 'https://nyc3.digitaloceanspaces.com',
    bucket: 'thrust-staging-midias',
    chave: 'chave',
    segredo: 'segredo',
  });
  assert.throws(() => lerConfig({ ...BASE, ...SPACES, SPACES_SECRET: '' }), /SPACES_SECRET/);
  assert.throws(() => lerConfig({ ...BASE, ...SPACES, SPACES_BUCKET: '' }), /SPACES_BUCKET/);
});
