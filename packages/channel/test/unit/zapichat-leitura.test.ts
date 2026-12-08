// Leitura do webhook do Zapichat: um envelope por evento, com o objeto cru da Meta dentro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerEventosWhatsapp, lerEventosZapichat } from '../../src/index.ts';
import * as p from './whatsapp-payloads.ts';

const CANAL = 'aa665bbb-28d8-4a47-af72-827b188e15e6';
type Objeto = Record<string, unknown>;

// O payload passa por EventosEntrada (JSON) antes de ser lido.
const ler = (payload: unknown, canal = CANAL) => lerEventosZapichat(JSON.parse(JSON.stringify(payload)), canal);
const envelope = (event: string, data: Objeto, channelId = CANAL): Objeto => ({
  event,
  channel_id: channelId,
  occurred_at: '2026-12-03T21:40:12.512Z',
  data,
});

/** O `value` do payload de exemplo da Meta, de onde o Zapichat tira `data`. */
const valor = (meta: Objeto) =>
  ((meta.entry as Objeto[])[0]!.changes as Objeto[])[0]!.value as {
    metadata: Objeto;
    contacts?: Objeto[];
    messages?: Objeto[];
    statuses?: Objeto[];
  };
const recebida = (meta: Objeto, extra: Objeto = {}) => {
  const v = valor(meta);
  return envelope('message.received', {
    message: v.messages![0],
    contacts: v.contacts,
    metadata: v.metadata,
    ...extra,
  });
};
const status = (meta: Objeto) => {
  const v = valor(meta);
  return envelope('message.status', { status: v.statuses![0], metadata: { phone_number_id: p.PHONE_NUMBER_ID } });
};

test('message.received é lida como a mesma mensagem que a Meta entregaria direto', () => {
  for (const meta of [
    p.texto,
    p.textoDeAnuncio,
    p.audio,
    p.imagem,
    p.documento,
    p.botao,
    p.botaoInterativo,
    p.localizacao,
    p.reacao,
    p.contato,
    p.naoSuportada,
  ]) {
    const esperado = lerEventosWhatsapp(JSON.parse(JSON.stringify(meta)));
    assert.equal(esperado.length, 1);
    assert.deepEqual(ler(recebida(meta)), esperado);
  }
});

test('a mensagem traz o número, o remetente e o nome do perfil', () => {
  assert.deepEqual(ler(recebida(p.texto)), [
    {
      tipo: 'mensagem',
      phoneNumberId: p.PHONE_NUMBER_ID,
      waMessageId: 'wamid.TEXTO',
      dataWhatsapp: new Date(1796731200 * 1000),
      de: { telefone: p.TELEFONE, bsuid: p.BSUID, nomePerfil: 'Marina Souza' },
      texto: 'Oi, vi o anúncio',
    },
  ]);
});

test('eco da mensagem enviada pelo celular do dono do número não vira mensagem do lead', () => {
  assert.deepEqual(ler(recebida(p.texto, { echo: true, direction: 'outbound' })), []);
  assert.deepEqual(ler(recebida(p.texto, { echo: true })), []);
  assert.deepEqual(ler(recebida(p.texto, { direction: 'outbound' })), []);
});

test('message.status é lido como o status da Meta, com o erro do failed', () => {
  for (const meta of [p.statusEnviada, p.statusEntregue, p.statusLida, p.statusFalhou]) {
    const esperado = lerEventosWhatsapp(JSON.parse(JSON.stringify(meta)));
    assert.equal(esperado.length, 1);
    assert.deepEqual(ler(status(meta)), esperado);
  }
  assert.deepEqual(ler(status(p.statusDesconhecido)), []);
});

test('canal desconectado ou com problema vira erro do canal, com o motivo', () => {
  assert.deepEqual(
    ler(
      envelope('channel.disconnected', {
        status: 'disconnected',
        phone_number_id: p.PHONE_NUMBER_ID,
        reason: 'deauthorized',
      }),
    ),
    [{ tipo: 'erro', phoneNumberId: p.PHONE_NUMBER_ID, codigo: 'zapichat_disconnected_deauthorized', detalhe: null }],
  );
  assert.deepEqual(
    ler(
      envelope('channel.attention', {
        status: 'attention',
        phone_number_id: p.PHONE_NUMBER_ID,
        reason: 'restricted',
        detail: 'RESTRICTED',
      }),
    ),
    [
      {
        tipo: 'erro',
        phoneNumberId: p.PHONE_NUMBER_ID,
        codigo: 'zapichat_attention_restricted',
        detalhe: 'RESTRICTED',
      },
    ],
  );
  // O motivo pode vir nulo.
  assert.deepEqual(
    ler(envelope('channel.disconnected', { status: 'disconnected', phone_number_id: p.PHONE_NUMBER_ID, reason: null })),
    [{ tipo: 'erro', phoneNumberId: p.PHONE_NUMBER_ID, codigo: 'zapichat_disconnected', detalhe: null }],
  );
});

test('eventos que não mexem na conversa são ignorados, inclusive os que o Zapichat criar depois', () => {
  for (const e of [
    envelope('channel.connected', { status: 'connected', phone_number_id: p.PHONE_NUMBER_ID }),
    envelope('channel.quality_changed', { phone_number_id: p.PHONE_NUMBER_ID, previous: 'GREEN', current: 'YELLOW' }),
    envelope('template.status_changed', { template: { id: '1', name: 'x', language: 'pt_BR', status: 'APPROVED' } }),
    envelope('evento.novo', { qualquer: 'coisa' }),
  ]) {
    assert.deepEqual(ler(e), [], String(e.event));
  }
});

test('envelope de outro canal é ignorado', () => {
  assert.deepEqual(ler(recebida(p.texto), 'outro-canal'), []);
});

test('payload que não é envelope do Zapichat devolve []', () => {
  for (const payload of [p.texto, { origem: 'simulador' }, null, 'texto', [], { event: 'message.received' }]) {
    assert.deepEqual(ler(payload), []);
  }
});

test('message.received sem o número que recebeu é erro, não mensagem perdida em silêncio', () => {
  const semNumero = envelope('message.received', { message: valor(p.texto).messages![0], contacts: [] });
  assert.throws(() => ler(semNumero), /phone_number_id/);
});
