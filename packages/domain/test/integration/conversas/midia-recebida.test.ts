// Mídia recebida (spec, "Funções do Controle"): gravarMidia registra o arquivo baixado para o
// Spaces, e gravarMensagem completa a mensagem do lead com o texto da transcrição ou da visão.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, eventoMensagem, receber, conversaDoLead, mensagensDa, jobsDa, apagarJobs } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  midiasDoTurno,
  gravarMidia,
  gravarMensagem,
  gravarModeracaoDaMidia,
  moderacaoDasMidiasDoTurno,
  midiasSemArquivo,
  gravarMidiaRecuperada,
  midiaABuscar,
  finalizarTurno,
  textosDoLeadNoTurno,
  TEXTOS_FIXOS,
  PHONE_NUMBER_ID_TESTE,
  type EventoCanal,
  type EventoMensagem,
  type TurnoEmCurso,
} from './apoio-midia.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let turno: TurnoEmCurso;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const mensagem = (o: Partial<EventoMensagem>): EventoCanal =>
  ({ ...eventoMensagem({ texto: '', data: relogio.agora() }), ...o }) as EventoCanal;

async function receberEPegar(...eventos: EventoCanal[]) {
  for (const e of eventos) {
    await receber(db, relogio, e);
    relogio.avancar(500);
  }
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
  await apagarJobs(pool);
}

const AUDIO = { midia: { tipo: 'audio', waMediaId: 'media-audio', mime: 'audio/ogg; codecs=opus' } } as const;
const IMAGEM = {
  texto: 'É esse o prédio?',
  midia: { tipo: 'imagem', waMediaId: 'media-imagem', mime: 'image/jpeg' },
} as const;

test('as mídias a ler no turno são o áudio e a imagem ainda sem texto, com o número que as recebeu', async () => {
  await receberEPegar(
    mensagem({ ...AUDIO, waMessageId: 'wamid.1' }),
    mensagem({ ...IMAGEM, waMessageId: 'wamid.2' }),
    mensagem({ midia: { tipo: 'video', waMediaId: 'media-video', mime: 'video/mp4' }, waMessageId: 'wamid.3' }),
  );
  const midias = await midiasDoTurno(db, turno.turnId);
  assert.deepEqual(
    midias.map((m) => [m.tipo, m.waMediaId, m.mime, m.storageKey, m.phoneNumberId, m.conversaId]),
    [
      ['audio', 'media-audio', 'audio/ogg; codecs=opus', null, PHONE_NUMBER_ID_TESTE, conversaId],
      ['imagem', 'media-imagem', 'image/jpeg', null, PHONE_NUMBER_ID_TESTE, conversaId],
    ],
  );
});

test('gravarMidia registra onde o arquivo ficou, e gravarMensagem troca o marcador pela transcrição', async () => {
  await receberEPegar(mensagem({ ...AUDIO, waMessageId: 'wamid.1' }));
  const [midia] = await midiasDoTurno(db, turno.turnId);
  await gravarMidia(
    db,
    turno,
    { midiaId: midia!.id, storageKey: 'recebidas/c/m.ogg', mime: 'audio/ogg', tamanho: 1234 },
    relogio,
  );
  await gravarMensagem(
    db,
    turno,
    { midiaId: midia!.id, texto: 'Oi, meu CPF é 123.456.789-09 e quero visitar sábado' },
    relogio,
  );

  const { rows } = await pool.query(`SELECT "storageKey", mime, tamanho, descricao FROM "Midias"`);
  assert.equal(rows[0].storageKey, 'recebidas/c/m.ogg');
  assert.equal(rows[0].tamanho, 1234);
  const [m] = await mensagensDa(pool, conversaId, 'entrada');
  assert.match(m.texto, /^\[áudio do lead\] Oi, meu CPF é /);
  assert.doesNotMatch(m.texto, /123\.456\.789-09/, 'a limpeza de dados sensíveis vale para a transcrição');
  assert.equal(rows[0].descricao, m.texto.replace('[áudio do lead] ', ''));
  assert.deepEqual(await midiasDoTurno(db, turno.turnId), [], 'mídia já lida não volta');
});

test('na imagem, a descrição fica no marcador e a legenda do lead é mantida', async () => {
  await receberEPegar(mensagem({ ...IMAGEM, waMessageId: 'wamid.2' }));
  const [midia] = await midiasDoTurno(db, turno.turnId);
  await gravarMensagem(db, turno, { midiaId: midia!.id, texto: 'Fachada de um prédio residencial alto' }, relogio);
  const [m] = await mensagensDa(pool, conversaId, 'entrada');
  assert.equal(m.texto, '[imagem do lead: Fachada de um prédio residencial alto] É esse o prédio?');
});

test('os textos do lead no turno vão para a Moderation depois da leitura da mídia', async () => {
  await receberEPegar(
    eventoMensagem({ texto: 'bom dia', data: relogio.agora(), waMessageId: 'wamid.0' }),
    mensagem({ ...AUDIO, waMessageId: 'wamid.1' }),
  );
  const [midia] = await midiasDoTurno(db, turno.turnId);
  await gravarMensagem(db, turno, { midiaId: midia!.id, texto: 'quero visitar' }, relogio);
  assert.deepEqual(await textosDoLeadNoTurno(db, turno.turnId), ['bom dia', '[áudio do lead] quero visitar']);
});

test('mídia que não abre encerra o turno em falhou e envia o fallback específico', async () => {
  await receberEPegar(mensagem({ ...AUDIO, waMessageId: 'wamid.1' }));
  const gravou = await finalizarTurno(
    db,
    turno,
    { status: 'falhou', lastError: 'mídia: download recusado', fallback: 'midia' },
    relogio,
  );
  assert.equal(gravou, true);
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => [m.origem, m.texto, m.status]),
    [['fallback', TEXTOS_FIXOS.midiaNaoAbre, 'pendente']],
  );
  assert.equal((await jobsDa(pool, 'enviarMensagem')).length, 1);
});

test('mídia sem arquivo só aparece para a recuperação depois de o turno acabar, e só áudio e imagem', async () => {
  await receberEPegar(
    mensagem({ ...AUDIO, waMessageId: 'wamid.1' }),
    mensagem({ ...IMAGEM, waMessageId: 'wamid.2' }),
    mensagem({ midia: { tipo: 'video', waMediaId: 'media-video', mime: 'video/mp4' }, waMessageId: 'wamid.3' }),
  );
  assert.deepEqual(await midiasSemArquivo(db), [], 'o turno em curso ainda pode gravar o arquivo');

  await finalizarTurno(db, turno, { status: 'falhou', lastError: 'mídia: fetch failed', fallback: 'midia' }, relogio);
  const midias = await midiasSemArquivo(db);
  assert.deepEqual(
    midias.map((m) => [m.tipo, m.waMediaId, m.mime, m.phoneNumberId, m.conversaId]),
    [
      ['audio', 'media-audio', 'audio/ogg; codecs=opus', PHONE_NUMBER_ID_TESTE, conversaId],
      ['imagem', 'media-imagem', 'image/jpeg', PHONE_NUMBER_ID_TESTE, conversaId],
    ],
  );
});

test('a recuperação deixa de fora a mídia de turno encerrado em ok: a equipe busca no painel se quiser', async () => {
  // Turno em ok sem arquivo é o que o Controle pulou (com_humano, opt-out, limite): o agente não leu a mídia.
  await receberEPegar(mensagem({ ...AUDIO, waMessageId: 'wamid.1' }));
  await finalizarTurno(db, turno, { status: 'ok' }, relogio);
  assert.deepEqual(await midiasSemArquivo(db), []);
});

test('a mídia recuperada ganha o arquivo uma vez só, sem mexer na mensagem nem no turno', async () => {
  await receberEPegar(mensagem({ ...AUDIO, waMessageId: 'wamid.1' }));
  await finalizarTurno(db, turno, { status: 'falhou', lastError: 'mídia: fetch failed', fallback: 'midia' }, relogio);
  const [midia] = await midiasSemArquivo(db);
  const arquivo = { midiaId: midia!.id, storageKey: 'recebidas/c/m.ogg', mime: 'audio/ogg', tamanho: 1234 };

  assert.equal(await gravarMidiaRecuperada(db, arquivo, relogio), true);
  assert.equal(await gravarMidiaRecuperada(db, { ...arquivo, storageKey: 'recebidas/c/outra.ogg' }, relogio), false);

  const { rows } = await pool.query(`SELECT "storageKey", mime, tamanho, descricao FROM "Midias"`);
  assert.deepEqual(rows[0], { storageKey: 'recebidas/c/m.ogg', mime: 'audio/ogg', tamanho: 1234, descricao: null });
  const [m] = await mensagensDa(pool, conversaId, 'entrada');
  assert.equal(m.texto, '[o lead enviou um áudio]');
  const turns = await pool.query(`SELECT status FROM "Turns"`);
  assert.deepEqual(
    turns.rows.map((t) => t.status),
    ['falhou'],
  );
  assert.deepEqual(await midiasSemArquivo(db), [], 'mídia já recuperada não volta');
});

test('a Moderation da imagem fica na mídia, e as categorias do turno saem sem repetição', async () => {
  await receberEPegar(
    mensagem({ ...IMAGEM, waMessageId: 'wamid.1' }),
    mensagem({ ...IMAGEM, midia: { ...IMAGEM.midia, waMediaId: 'media-imagem-2' }, waMessageId: 'wamid.2' }),
    mensagem({ ...IMAGEM, midia: { ...IMAGEM.midia, waMediaId: 'media-imagem-3' }, waMessageId: 'wamid.3' }),
  );
  const [a, b, c] = await midiasDoTurno(db, turno.turnId);
  assert.deepEqual([a!.moderada, b!.moderada, c!.moderada], [false, false, false]);
  assert.deepEqual(await moderacaoDasMidiasDoTurno(db, turno.turnId), []);

  await gravarModeracaoDaMidia(db, turno, { midiaId: a!.id, categorias: ['violence', 'violence/graphic'] }, relogio);
  await gravarModeracaoDaMidia(db, turno, { midiaId: b!.id, categorias: ['violence'] }, relogio);
  // Imagem classificada sem nenhuma categoria: passou pela Moderation, e a lista fica vazia.
  await gravarModeracaoDaMidia(db, turno, { midiaId: c!.id, categorias: [] }, relogio);

  assert.deepEqual(
    (await midiasDoTurno(db, turno.turnId)).map((m) => m.moderada),
    [true, true, true],
  );
  assert.deepEqual(await moderacaoDasMidiasDoTurno(db, turno.turnId), ['violence', 'violence/graphic']);
  const { rows } = await pool.query(`SELECT moderacao, "moderadaEm" FROM "Midias" ORDER BY "createdAt", id`);
  assert.deepEqual(
    rows.map((m) => [m.moderacao, m.moderadaEm]),
    [
      [['violence', 'violence/graphic'], relogio.agora()],
      [['violence'], relogio.agora()],
      [[], relogio.agora()],
    ],
  );
});

test('a busca pedida no painel leva o alvo na Meta e a chave, até a mídia ganhar o arquivo', async () => {
  await receberEPegar(mensagem({ ...AUDIO, waMessageId: 'wamid.1' }));
  await finalizarTurno(db, turno, { status: 'ok' }, relogio);
  const { rows } = await pool.query(`SELECT id FROM "Midias"`);
  const midiaId = rows[0].id as string;
  assert.equal(await midiaABuscar(db, midiaId), null, 'sem pedido, o worker não busca');

  await pool.query(`UPDATE "Midias" SET "buscaPedidaEm" = now() WHERE id = $1`, [midiaId]);
  const alvo = await midiaABuscar(db, midiaId);
  assert.deepEqual(
    [alvo?.id, alvo?.tipo, alvo?.waMediaId, alvo?.mime, alvo?.phoneNumberId, alvo?.conversaId],
    [midiaId, 'audio', 'media-audio', 'audio/ogg; codecs=opus', PHONE_NUMBER_ID_TESTE, conversaId],
  );

  await gravarMidiaRecuperada(db, { midiaId, storageKey: 'recebidas/c/m.ogg', mime: 'audio/ogg', tamanho: 1 }, relogio);
  assert.equal(await midiaABuscar(db, midiaId), null, 'com o arquivo guardado, não há o que buscar');
});
