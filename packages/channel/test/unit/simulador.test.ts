import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import type { EventoMensagem } from '@thrust/domain';
import { criarCanalSimulador as criarCanal, payloadSimulador, PHONE_NUMBER_ID_SIMULADOR } from '../../src/index.ts';

/** O simulador só gera eventos de mensagem. */
function criarCanalSimulador(...args: Parameters<typeof criarCanal>) {
  const canal = criarCanal(...args);
  return { ...canal, lerEventos: (payload: unknown) => canal.lerEventos(payload) as EventoMensagem[] };
}

const DATA = new Date('2026-12-01T12:00:00Z');
// O payload passa por EventosEntrada (JSON) antes de ser lido.
const peloBanco = (p: unknown) => JSON.parse(JSON.stringify(p)) as unknown;

test('o payload do simulador vira um evento de mensagem normalizado', () => {
  const canal = criarCanalSimulador();
  const payload = payloadSimulador({ telefone: '5511988887777', nome: 'Marina', texto: 'oi', data: DATA });
  const [evento, ...resto] = canal.lerEventos(peloBanco(payload));
  assert.equal(resto.length, 0);
  assert.deepEqual(evento, {
    tipo: 'mensagem',
    phoneNumberId: PHONE_NUMBER_ID_SIMULADOR,
    waMessageId: evento!.waMessageId,
    dataWhatsapp: DATA,
    de: { telefone: '5511988887777', bsuid: null, nomePerfil: 'Marina' },
    texto: 'oi',
  });
  assert.match(evento!.waMessageId, /^sim\./);
});

test('cada mensagem do simulador tem um id próprio, e o id informado é mantido', () => {
  const a = payloadSimulador({ telefone: '1', nome: 'A', texto: 'x', data: DATA });
  const b = payloadSimulador({ telefone: '1', nome: 'A', texto: 'x', data: DATA });
  const canal = criarCanalSimulador();
  assert.notEqual(canal.lerEventos(a)[0]!.waMessageId, canal.lerEventos(b)[0]!.waMessageId);
  const fixo = payloadSimulador({ telefone: '1', nome: 'A', texto: 'x', data: DATA, id: 'sim.repetido' });
  assert.equal(canal.lerEventos(fixo)[0]!.waMessageId, 'sim.repetido');
});

test('o simulador também simula a chegada por anúncio e o lead só com BSUID', () => {
  const payload = payloadSimulador({
    telefone: null,
    bsuid: 'BR.bsuid.1',
    nome: 'Marina',
    texto: 'vi o anúncio',
    data: DATA,
    referral: { sourceId: 'ad-1', ctwaClid: 'clid-1' },
  });
  const [evento] = criarCanalSimulador().lerEventos(peloBanco(payload));
  assert.deepEqual(evento!.de, { telefone: null, bsuid: 'BR.bsuid.1', nomePerfil: 'Marina' });
  assert.deepEqual(evento!.referral, { sourceId: 'ad-1', ctwaClid: 'clid-1' });
});

test('payload de outra origem não é do simulador e não gera evento', () => {
  const canal = criarCanalSimulador();
  assert.deepEqual(canal.lerEventos({ object: 'whatsapp_business_account', entry: [] }), []);
  assert.deepEqual(canal.lerEventos(null), []);
});

test('payload do simulador malformado lança erro, para o job falhar e aparecer no log', () => {
  const canal = criarCanalSimulador();
  assert.throws(() => canal.lerEventos({ origem: 'simulador', mensagens: [{ texto: 'sem remetente' }] }));
});

test('o envio pelo simulador sempre sai, com um waMessageId novo', async () => {
  const canal = criarCanalSimulador();
  const envio = {
    mensagemId: crypto.randomUUID(),
    phoneNumberId: PHONE_NUMBER_ID_SIMULADOR,
    destino: { telefone: '5511988887777', bsuid: null },
    texto: 'Oi!',
  };
  const r1 = await canal.enviarTexto(envio);
  const r2 = await canal.enviarTexto(envio);
  assert.equal(r1.status, 'enviada');
  assert.ok(r1.status === 'enviada' && r2.status === 'enviada' && r1.waMessageId !== r2.waMessageId);
});

test('o indicador de digitação avisa quem estiver ouvindo', async () => {
  const aoDigitar = mock.fn(async () => {});
  const canal = criarCanalSimulador({ aoDigitar });
  const alvo = { phoneNumberId: PHONE_NUMBER_ID_SIMULADOR, waMessageId: 'sim.1' };
  await canal.digitando(alvo);
  assert.equal(aoDigitar.mock.callCount(), 1);
  assert.deepEqual(aoDigitar.mock.calls[0]!.arguments, [alvo]);
  await criarCanalSimulador().digitando(alvo); // sem ninguém ouvindo, não faz nada
});
