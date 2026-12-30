// O worker atende dois canais ao mesmo tempo: o simulador e o número real.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import {
  criarCanalRoteado,
  criarCanalSimulador,
  payloadSimulador,
  PHONE_NUMBER_ID_SIMULADOR,
} from '../../src/index.ts';
import type { Canal } from '../../src/index.ts';
import * as p from './whatsapp-payloads.ts';

const DESTINO = { telefone: '5511988887777', bsuid: null };

function canalReal() {
  const canal: Canal = {
    lerEventos: (payload) =>
      (payload as { object?: string } | null)?.object === 'whatsapp_business_account'
        ? [{ tipo: 'erro', phoneNumberId: p.PHONE_NUMBER_ID, codigo: 'lido', detalhe: null }]
        : [],
    enviarTexto: async () => ({ status: 'enviada', waMessageId: 'wamid.REAL' }),
    enviarMidia: async () => ({ status: 'enviada', waMessageId: 'wamid.REAL' }),
    enviarTemplate: async () => ({ status: 'enviada', waMessageId: 'wamid.REAL' }),
    enviarInterativa: async () => ({ status: 'enviada', waMessageId: 'wamid.REAL' }),
    digitando: async () => {},
    baixarMidia: async () => ({ bytes: new Uint8Array([7]), mime: 'image/jpeg' }),
  };
  return canal;
}

test('cada payload é lido pelo adaptador que o reconhece', () => {
  const canal = criarCanalRoteado({ simulador: criarCanalSimulador(), whatsapp: canalReal() });
  const doSimulador = payloadSimulador({ telefone: '1', texto: 'oi', data: new Date() });
  assert.deepEqual(
    canal.lerEventos(doSimulador).map((e) => e.tipo),
    ['mensagem'],
  );
  assert.deepEqual(
    canal.lerEventos(p.texto).map((e) => e.tipo),
    ['erro'],
  );
  assert.deepEqual(canal.lerEventos({ outra: 'coisa' }), []);
});

test('o envio e o indicador de digitação seguem o número: o do simulador não chega à Meta', async () => {
  const whatsapp = canalReal();
  const enviarReal = mock.method(whatsapp, 'enviarTexto');
  const digitarReal = mock.method(whatsapp, 'digitando');
  const aoDigitar = mock.fn(async () => {});
  const canal = criarCanalRoteado({ simulador: criarCanalSimulador({ aoDigitar }), whatsapp });

  const sim = await canal.enviarTexto({
    mensagemId: 'm1',
    phoneNumberId: PHONE_NUMBER_ID_SIMULADOR,
    destino: DESTINO,
    texto: 'oi',
  });
  assert.equal(sim.status === 'enviada' && sim.waMessageId.startsWith('sim.'), true);
  assert.equal(enviarReal.mock.callCount(), 0);

  const real = await canal.enviarTexto({
    mensagemId: 'm2',
    phoneNumberId: p.PHONE_NUMBER_ID,
    destino: DESTINO,
    texto: 'oi',
  });
  assert.deepEqual(real, { status: 'enviada', waMessageId: 'wamid.REAL' });

  await canal.digitando({ phoneNumberId: PHONE_NUMBER_ID_SIMULADOR, waMessageId: 'sim.1' });
  await canal.digitando({ phoneNumberId: p.PHONE_NUMBER_ID, waMessageId: 'wamid.1' });
  assert.equal(aoDigitar.mock.callCount(), 1);
  assert.equal(digitarReal.mock.callCount(), 1);
});

test('sem o canal real configurado, o envio para um número real falha sem sair', async () => {
  const canal = criarCanalRoteado({ simulador: criarCanalSimulador(), whatsapp: null });
  const envio = { mensagemId: 'm', phoneNumberId: p.PHONE_NUMBER_ID, destino: DESTINO };
  const falhou = { status: 'falhou', codigoErro: 'canal_nao_configurado' };
  assert.deepEqual(await canal.enviarTexto({ ...envio, texto: 'oi' }), falhou);
  assert.deepEqual(await canal.enviarMidia({ ...envio, tipo: 'imagem', link: 'https://x/y.jpg' }), falhou);
  assert.deepEqual(await canal.enviarTemplate({ ...envio, nome: 't', idioma: 'pt_BR', parametros: {} }), falhou);
  await canal.digitando({ phoneNumberId: p.PHONE_NUMBER_ID, waMessageId: 'wamid.1' }); // não lança
  // O webhook pode chegar antes do token: o payload da Meta é lido do mesmo jeito.
  assert.deepEqual(
    canal.lerEventos(p.texto).map((e) => e.tipo),
    ['mensagem'],
  );
});

test('a mídia é baixada pelo canal do número, e o simulador não tem mídia', async () => {
  const canal = criarCanalRoteado({ simulador: criarCanalSimulador(), whatsapp: canalReal() });
  const real = await canal.baixarMidia({ phoneNumberId: p.PHONE_NUMBER_ID, waMediaId: 'm' });
  assert.deepEqual([...real.bytes], [7]);
  await assert.rejects(canal.baixarMidia({ phoneNumberId: PHONE_NUMBER_ID_SIMULADOR, waMediaId: 'm' }));
  const semReal = criarCanalRoteado({ simulador: criarCanalSimulador(), whatsapp: null });
  await assert.rejects(semReal.baixarMidia({ phoneNumberId: p.PHONE_NUMBER_ID, waMediaId: 'm' }));
});
