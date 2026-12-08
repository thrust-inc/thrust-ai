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

// --- Zapichat (canal provisório) ---

const ZAPICHAT = {
  ZAPICHAT_API_KEY: 'zpk_test_ab12cd34_segredo',
  ZAPICHAT_CHANNEL_ID: 'aa665bbb-28d8-4a47-af72-827b188e15e6',
  ZAPICHAT_BASE_URL: 'https://api.zapichat.test/public-api',
  META_PHONE_NUMBER_ID: '106540352242922',
  META_WABA_ID: '102290129340398',
};

test('sem as variáveis do Zapichat, ele fica desligado', () => {
  assert.equal(lerConfig(BASE).zapichat, null);
  assert.equal(lerConfig({ ...BASE, ...META }).zapichat, null);
});

test('com a chave, o canal e o endereço do Zapichat, o número real sai por ele, com os ids do número', () => {
  const config = lerConfig({ ...BASE, ...ZAPICHAT });
  assert.deepEqual(config.zapichat, {
    apiKey: 'zpk_test_ab12cd34_segredo',
    channelId: 'aa665bbb-28d8-4a47-af72-827b188e15e6',
    baseUrl: 'https://api.zapichat.test/public-api',
    phoneNumberId: '106540352242922',
    wabaId: '102290129340398',
  });
  assert.equal(config.whatsapp, null);
});

test('com só parte das variáveis do Zapichat, o worker não sobe', () => {
  for (const falta of Object.keys(ZAPICHAT)) {
    assert.throws(() => lerConfig({ ...BASE, ...ZAPICHAT, [falta]: '' }), new RegExp(falta), falta);
  }
});

test('o token da Meta e o Zapichat juntos não sobem: o número real tem um canal só', () => {
  assert.throws(() => lerConfig({ ...BASE, ...META, ...ZAPICHAT }), /META_ACCESS_TOKEN/);
});

test('o endereço do Zapichat tem de ser https', () => {
  for (const url of ['http://api.zapichat.test', 'api.zapichat.test', 'não é url']) {
    assert.throws(() => lerConfig({ ...BASE, ...ZAPICHAT, ZAPICHAT_BASE_URL: url }), /ZAPICHAT_BASE_URL/, url);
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

const EMAIL = {
  RESEND_API_KEY: 're_teste',
  EMAIL_REMETENTE: 'Thrust <convites@mail.thrust.test>',
  PAINEL_URL: 'https://painel.thrust.test',
};

test('sem a chave do Resend, o e-mail fica desligado, e o endereço do painel tem padrão local', () => {
  const config = lerConfig(BASE);
  assert.equal(config.email, null);
  assert.equal(config.urlPainel, 'http://localhost:3000');
  // O endereço do painel vem fixo no spec do app: sem a chave, o e-mail segue desligado.
  assert.equal(lerConfig({ ...BASE, PAINEL_URL: EMAIL.PAINEL_URL }).email, null);
  assert.equal(lerConfig({ ...BASE, PAINEL_URL: EMAIL.PAINEL_URL }).urlPainel, EMAIL.PAINEL_URL);
});

test('com a chave do Resend, o remetente e o endereço do painel são obrigatórios', () => {
  assert.deepEqual(lerConfig({ ...BASE, ...EMAIL }).email, {
    apiKey: 're_teste',
    remetente: 'Thrust <convites@mail.thrust.test>',
  });
  assert.throws(() => lerConfig({ ...BASE, ...EMAIL, EMAIL_REMETENTE: '' }), /EMAIL_REMETENTE/);
  assert.throws(() => lerConfig({ ...BASE, ...EMAIL, PAINEL_URL: '' }), /PAINEL_URL/);
});

test('com e-mail real, o endereço do painel tem de ser https e sem caminho', () => {
  assert.throws(() => lerConfig({ ...BASE, ...EMAIL, PAINEL_URL: 'http://painel.thrust.test' }), /PAINEL_URL/);
  assert.throws(() => lerConfig({ ...BASE, ...EMAIL, PAINEL_URL: 'nao-e-url' }), /PAINEL_URL/);
  assert.equal(
    lerConfig({ ...BASE, ...EMAIL, PAINEL_URL: 'https://painel.thrust.test/' }).urlPainel,
    'https://painel.thrust.test',
  );
});

test('o e-mail só é simulado com pedido explícito, e nunca em produção nem junto com o Resend', () => {
  assert.equal(lerConfig(BASE).emailSimulado, false);
  assert.equal(lerConfig({ ...BASE, NODE_ENV: 'development' }).emailSimulado, false);
  assert.equal(lerConfig({ ...BASE, EMAIL_SIMULADO: 'true' }).emailSimulado, true);
  assert.equal(lerConfig({ ...BASE, EMAIL_SIMULADO: '1' }).emailSimulado, false);
  assert.throws(() => lerConfig({ ...BASE, EMAIL_SIMULADO: 'true', NODE_ENV: 'production' }), /EMAIL_SIMULADO/);
  assert.throws(() => lerConfig({ ...BASE, ...EMAIL, EMAIL_SIMULADO: 'true' }), /EMAIL_SIMULADO/);
  assert.equal(lerConfig({ ...BASE, ...EMAIL }).emailSimulado, false);
});
