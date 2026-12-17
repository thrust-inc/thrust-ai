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
    modeloPortao: 'gpt-6.1-terra',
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

test('os modelos do portão, de visão e de transcrição vêm da configuração, quando definidos (A15, A46)', () => {
  const config = lerConfig({
    ...BASE,
    OPENAI_MODEL_PORTAO: 'portao-x',
    OPENAI_MODEL_VISAO: 'visao-x',
    OPENAI_MODEL_TRANSCRICAO: 'transcricao-x',
  });
  assert.equal(config.openai.modeloPortao, 'portao-x');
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

test('com o bucket dentro do SPACES_ENDPOINT, o worker não sobe', () => {
  // O storage junta o bucket na frente do endpoint: com ele repetido, o endereço não existe.
  const comBucket = {
    ...SPACES,
    SPACES_ENDPOINT: 'https://thrust-midias.nyc3.digitaloceanspaces.com',
    SPACES_BUCKET: 'thrust-midias',
  };
  assert.throws(() => lerConfig({ ...BASE, ...comBucket }), /SPACES_ENDPOINT.*https:\/\/nyc3\.digitaloceanspaces\.com/);
  assert.throws(
    () => lerConfig({ ...BASE, ...SPACES, SPACES_ENDPOINT: 'nyc3.digitaloceanspaces.com' }),
    /SPACES_ENDPOINT/,
  );
  assert.throws(
    () => lerConfig({ ...BASE, ...SPACES, SPACES_ENDPOINT: 'https://nyc3.digitaloceanspaces.com/midias' }),
    /SPACES_ENDPOINT/,
  );
  // A barra no fim não muda o endereço.
  assert.equal(
    lerConfig({ ...BASE, ...SPACES, SPACES_ENDPOINT: 'https://nyc3.digitaloceanspaces.com/' }).spaces?.endpoint,
    'https://nyc3.digitaloceanspaces.com',
  );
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

test('sem a chave do Resend o e-mail fica desligado, e não há modo simulado no worker', () => {
  const config = lerConfig({ ...BASE, EMAIL_SIMULADO: 'true' });
  assert.equal(config.email, null);
  assert.ok(!('emailSimulado' in config));
});

test('a conta de anúncios é opcional e exige a configuração da Meta (A41)', () => {
  assert.equal(lerConfig({ ...BASE, ...META }).contaAnuncios, null);
  assert.equal(lerConfig({ ...BASE, ...META, META_AD_ACCOUNT_ID: '123' }).contaAnuncios, '123');
  assert.throws(() => lerConfig({ ...BASE, META_AD_ACCOUNT_ID: '123' }), /META_AD_ACCOUNT_ID/);
});

test('o conjunto de dados dos eventos é opcional e exige a configuração da Meta (A42)', () => {
  assert.equal(lerConfig({ ...BASE, ...META }).eventosMeta, null);
  assert.deepEqual(lerConfig({ ...BASE, ...META, META_DATASET_ID: '555' }).eventosMeta, {
    datasetId: '555',
    offline: false,
  });
  assert.throws(() => lerConfig({ ...BASE, META_DATASET_ID: '555' }), /META_DATASET_ID/);
  // O evento offline leva o telefone do lead em hash: só sai com a variável dele ligada (A44).
  assert.equal(
    lerConfig({ ...BASE, ...META, META_DATASET_ID: '555', META_EVENTOS_OFFLINE: 'true' }).eventosMeta?.offline,
    true,
  );
  assert.throws(() => lerConfig({ ...BASE, ...META, META_EVENTOS_OFFLINE: 'true' }), /META_EVENTOS_OFFLINE/);
});

test('AGENTE_PAUSADO=true pausa o agente; vazia ou false, o agente atende (A51)', () => {
  assert.equal(lerConfig(BASE).agentePausado, false);
  assert.equal(lerConfig({ ...BASE, AGENTE_PAUSADO: '' }).agentePausado, false);
  assert.equal(lerConfig({ ...BASE, AGENTE_PAUSADO: 'false' }).agentePausado, false);
  assert.equal(lerConfig({ ...BASE, AGENTE_PAUSADO: 'true' }).agentePausado, true);
});

test('com outro valor em AGENTE_PAUSADO, o worker não sobe: um erro de digitação não religa o agente', () => {
  for (const valor of ['sim', '1', 'TRUE']) {
    assert.throws(() => lerConfig({ ...BASE, AGENTE_PAUSADO: valor }), /AGENTE_PAUSADO/, valor);
  }
});
