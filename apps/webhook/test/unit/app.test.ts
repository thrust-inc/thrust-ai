import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { criarApp, type Dependencias } from '../../src/app.ts';

const APP_SECRET = 'segredo-do-app';
const assinar = (corpo: string, segredo = APP_SECRET) =>
  `sha256=${createHmac('sha256', segredo).update(corpo).digest('hex')}`;

function app(o: Partial<Dependencias> = {}) {
  const registrarEvento = mock.fn<Dependencias['registrarEvento']>(async () => {});
  const deps: Dependencias = { bancoOk: async () => true, appSecret: APP_SECRET, registrarEvento, ...o };
  return { app: criarApp(deps), registrarEvento: deps.registrarEvento as typeof registrarEvento };
}

function post(corpo: string, assinatura?: string): RequestInit {
  return {
    method: 'POST',
    body: corpo,
    headers: { 'content-type': 'application/json', ...(assinatura ? { 'x-hub-signature-256': assinatura } : {}) },
  };
}

const CORPO = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [] }] });

test('health responde 200 com o banco no ar', async () => {
  const res = await app().app.request('/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, banco: true });
});

test('health responde 503 com o banco fora', async () => {
  const res = await app({ bancoOk: async () => false }).app.request('/health');
  assert.equal(res.status, 503);
});

test('assinatura inválida ou ausente é recusada, sem gravar nada', async () => {
  const { app: a, registrarEvento } = app();
  for (const assinatura of [undefined, assinar(CORPO, 'outro-segredo'), 'sha256=abc', assinar(CORPO + ' ')]) {
    const res = await a.request('/webhook', post(CORPO, assinatura));
    assert.equal(res.status, 401, String(assinatura));
  }
  assert.equal(registrarEvento.mock.callCount(), 0);
});

test('com assinatura válida, grava o payload e responde 200', async () => {
  const { app: a, registrarEvento } = app();
  const res = await a.request('/webhook', post(CORPO, assinar(CORPO)));
  assert.equal(res.status, 200);
  assert.equal(registrarEvento.mock.callCount(), 1);
  assert.deepEqual(registrarEvento.mock.calls[0]!.arguments[0], JSON.parse(CORPO));
});

test('com o banco fora, responde 500 para a Meta reenviar', async () => {
  const { app: a } = app({
    registrarEvento: async () => {
      throw new Error('connect ECONNREFUSED');
    },
  });
  const res = await a.request('/webhook', post(CORPO, assinar(CORPO)));
  assert.equal(res.status, 500);
});

test('responde só depois do commit', async () => {
  let confirmar!: () => void;
  const commit = new Promise<void>((resolve) => (confirmar = resolve));
  const { app: a } = app({ registrarEvento: () => commit });
  let respondeu = false;
  const resposta = Promise.resolve(a.request('/webhook', post(CORPO, assinar(CORPO)))).then((r) => {
    respondeu = true;
    return r;
  });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(respondeu, false, 'sem commit, sem resposta');
  confirmar();
  assert.equal((await resposta).status, 200);
});
