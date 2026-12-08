// O que o canal real traz além do texto: status de entrega, mídia, reação e erro do canal (A9).
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarCanal,
  eventoMensagem,
  receber,
  receberTexto,
  conversaDoLead,
  turnsDa,
  mensagensDa,
  PHONE_NUMBER_ID,
} from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  obterHistoricoConversa,
  type EventoCanal,
  type EventoMensagem,
  type EventoStatus,
} from '../../../src/index.ts';

const pool = novoPool();
const db = criarDb(novoPool());
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let waAccountId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  ({ waAccountId } = await criarCanal(pool));
  relogio = relogioFixo(T0);
});
after(async () => {
  await pool.end();
  await db.fechar();
});

/** Conversa com uma mensagem de saída, no estado pedido. */
async function comSaida(campos: { status: string; waMessageId: string | null }) {
  await receberTexto(db, relogio, 'oi');
  const conversa = await conversaDoLead(pool);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, status, "waMessageId", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'saida', 'agente', 'Olá!', $2::"StatusMensagem", $3, now()) RETURNING id`,
    [conversa.id, campos.status, campos.waMessageId],
  );
  return { conversaId: conversa.id as string, mensagemId: rows[0]!.id };
}

const status = (o: Partial<EventoStatus> & Pick<EventoStatus, 'status'>): EventoStatus => ({
  tipo: 'status',
  phoneNumberId: PHONE_NUMBER_ID,
  waMessageId: 'wamid.SAIDA',
  data: relogio.agora(),
  mensagemId: null,
  codigoErro: null,
  ...o,
});

const saida = async (conversaId: string) => (await mensagensDa(pool, conversaId, 'saida'))[0];

// --- Status de entrega ---

test('o status de entrega avança e não regride', async () => {
  const { conversaId } = await comSaida({ status: 'enviada', waMessageId: 'wamid.SAIDA' });
  await receber(db, relogio, status({ status: 'enviada' }));
  assert.equal((await saida(conversaId)).statusEntrega, 'enviada');
  await receber(db, relogio, status({ status: 'lida' }));
  assert.equal((await saida(conversaId)).statusEntrega, 'lida');
  // A Meta não garante a ordem: o entregue pode chegar depois do lida.
  await receber(db, relogio, status({ status: 'entregue' }));
  assert.equal((await saida(conversaId)).statusEntrega, 'lida');
});

test('o falhou sempre grava, com o código do erro, e depois dele nada muda', async () => {
  const { conversaId } = await comSaida({ status: 'enviada', waMessageId: 'wamid.SAIDA' });
  await receber(db, relogio, status({ status: 'entregue' }));
  await receber(db, relogio, status({ status: 'falhou', codigoErro: '131047' }));
  let m = await saida(conversaId);
  assert.deepEqual([m.statusEntrega, m.codigoErro, m.status], ['falhou', '131047', 'enviada']);
  await receber(db, relogio, status({ status: 'entregue' }));
  m = await saida(conversaId);
  assert.deepEqual([m.statusEntrega, m.codigoErro], ['falhou', '131047']);
});

test('a entrega que falhou aparece no histórico como possivelmente não entregue', async () => {
  const { conversaId } = await comSaida({ status: 'enviada', waMessageId: 'wamid.SAIDA' });
  await receber(db, relogio, status({ status: 'falhou', codigoErro: '131026' }));
  const historico = await obterHistoricoConversa(db, conversaId);
  const m = historico.find((h) => h.direcao === 'saida');
  assert.equal(m?.possivelmenteNaoEntregue, true);
});

test('o status que chega antes do waMessageId é aplicado pelo id da Mensagem', async () => {
  const { conversaId, mensagemId } = await comSaida({ status: 'enviando', waMessageId: null });
  await receber(db, relogio, status({ status: 'entregue', mensagemId }));
  const m = await saida(conversaId);
  assert.deepEqual([m.waMessageId, m.statusEntrega, m.status], ['wamid.SAIDA', 'entregue', 'enviando']);
});

test('o status de uma mensagem incerta mostra que ela saiu', async () => {
  const { conversaId, mensagemId } = await comSaida({ status: 'incerta', waMessageId: null });
  await receber(db, relogio, status({ status: 'enviada', mensagemId }));
  const m = await saida(conversaId);
  assert.deepEqual([m.waMessageId, m.statusEntrega, m.status], ['wamid.SAIDA', 'enviada', 'enviada']);
});

test('status de mensagem desconhecida é ignorado, e o evento termina processado', async () => {
  const { conversaId } = await comSaida({ status: 'enviada', waMessageId: 'wamid.OUTRA' });
  const id = await receber(
    db,
    relogio,
    status({ status: 'entregue' }),
    status({ status: 'entregue', mensagemId: 'não é um uuid' }),
    status({ status: 'entregue', mensagemId: '0193a1b2-0000-7000-8000-000000000001' }),
  );
  assert.equal((await saida(conversaId)).statusEntrega, null);
  const { rows } = await pool.query(`SELECT "dataProcessamento" FROM "EventosEntrada" WHERE id = $1`, [id]);
  assert.ok(rows[0].dataProcessamento);
});

// --- Mídia e tipos sem leitura ---

const mensagem = (o: Partial<EventoMensagem>): EventoCanal =>
  ({ ...eventoMensagem({ texto: '', data: relogio.agora() }), ...o }) as EventoCanal;

const midias = async () =>
  (await pool.query(`SELECT direcao, tipo, mime, "waMediaId", "storageKey", "mensagemId" FROM "Midias"`)).rows;

test('áudio grava a mídia recebida, ligada à mensagem, e cria o Turn', async () => {
  await receber(
    db,
    relogio,
    mensagem({ midia: { tipo: 'audio', waMediaId: 'media-1', mime: 'audio/ogg; codecs=opus' } }),
  );
  const conversa = await conversaDoLead(pool);
  const [m] = await mensagensDa(pool, conversa.id, 'entrada');
  assert.equal(m.texto, '[o lead enviou um áudio]');
  assert.deepEqual(await midias(), [
    {
      direcao: 'recebida',
      tipo: 'audio',
      mime: 'audio/ogg; codecs=opus',
      waMediaId: 'media-1',
      storageKey: null,
      mensagemId: m.id,
    },
  ]);
  assert.equal((await turnsDa(pool, conversa.id)).length, 1);
});

test('a legenda da imagem fica junto do marcador', async () => {
  await receber(
    db,
    relogio,
    mensagem({ texto: 'É esse o prédio?', midia: { tipo: 'imagem', waMediaId: 'media-2', mime: 'image/jpeg' } }),
  );
  const [m] = await mensagensDa(pool, (await conversaDoLead(pool)).id, 'entrada');
  assert.equal(m.texto, '[o lead enviou uma imagem] É esse o prédio?');
});

test('vídeo, documento, figurinha, contato e tipo desconhecido viram marcador para o agente (A9)', async () => {
  const casos: [Partial<EventoMensagem>, string][] = [
    [{ midia: { tipo: 'video', waMediaId: 'v', mime: 'video/mp4' } }, '[o lead enviou um vídeo]'],
    [{ midia: { tipo: 'documento', waMediaId: 'd', mime: 'application/pdf' } }, '[o lead enviou um documento]'],
    [{ midia: { tipo: 'figurinha', waMediaId: 'f', mime: 'image/webp' } }, '[o lead enviou uma figurinha]'],
    [{ semLeitura: 'contato' }, '[o lead enviou um contato]'],
    [{ semLeitura: 'desconhecido' }, '[o lead enviou uma mensagem de um tipo que não dá para ler por aqui]'],
  ];
  for (const [campos] of casos) {
    await receber(db, relogio, mensagem({ ...campos, waMessageId: `wamid.${crypto.randomUUID()}` }));
    relogio.avancar(1000);
  }
  const entrada = await mensagensDa(pool, (await conversaDoLead(pool)).id, 'entrada');
  assert.deepEqual(
    entrada.map((m) => m.texto),
    casos.map(([, texto]) => texto),
  );
  assert.equal((await midias()).length, 3);
});

// --- Reação e erro do canal ---

test('reação é gravada sem criar Turn nem renovar a janela (A9)', async () => {
  await receberTexto(db, relogio, 'oi', { waMessageId: 'wamid.ALVO' });
  const conversa = await conversaDoLead(pool);
  await pool.query(`UPDATE "Turns" SET status = 'ok' WHERE "conversaId" = $1`, [conversa.id]);
  relogio.avancar(60_000);
  const base = eventoMensagem({ texto: '', data: relogio.agora(), waMessageId: 'wamid.REACAO' }) as EventoMensagem;
  await receber(db, relogio, {
    tipo: 'reacao',
    phoneNumberId: base.phoneNumberId,
    waMessageId: base.waMessageId,
    dataWhatsapp: base.dataWhatsapp,
    de: base.de,
    alvoWaMessageId: 'wamid.ALVO',
    emoji: '👍',
  });

  const entrada = await mensagensDa(pool, conversa.id, 'entrada');
  assert.deepEqual(
    entrada.map((m) => [m.texto, m.turnId === null]),
    [
      ['oi', false],
      ['[o lead reagiu com 👍]', true],
    ],
  );
  assert.equal((await turnsDa(pool, conversa.id)).length, 1);
  assert.deepEqual((await conversaDoLead(pool)).dataUltimaEntrada, T0);
});

test('reação removida não grava nada', async () => {
  await receberTexto(db, relogio, 'oi', { waMessageId: 'wamid.ALVO' });
  const base = eventoMensagem({ texto: '', data: relogio.agora(), waMessageId: 'wamid.REACAO' }) as EventoMensagem;
  await receber(db, relogio, {
    tipo: 'reacao',
    phoneNumberId: base.phoneNumberId,
    waMessageId: base.waMessageId,
    dataWhatsapp: base.dataWhatsapp,
    de: base.de,
    alvoWaMessageId: 'wamid.ALVO',
    emoji: null,
  });
  assert.equal((await mensagensDa(pool, (await conversaDoLead(pool)).id, 'entrada')).length, 1);
});

test('o erro que o canal avisa fora de uma mensagem vai para Eventos', async () => {
  await receber(db, relogio, {
    tipo: 'erro',
    phoneNumberId: PHONE_NUMBER_ID,
    codigo: '130429',
    detalhe: 'Rate limit hit',
  });
  const { rows } = await pool.query(`SELECT tipo, entidade, "entidadeId", ator, dados FROM "Eventos"`);
  assert.deepEqual(rows, [
    {
      tipo: 'erro_canal',
      entidade: 'WaAccounts',
      entidadeId: waAccountId,
      ator: 'sistema',
      dados: { codigo: '130429', detalhe: 'Rate limit hit' },
    },
  ]);
});
