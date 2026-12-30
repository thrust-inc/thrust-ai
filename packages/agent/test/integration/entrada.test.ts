// Entrada do turno (spec, "Pipeline de entrada"): gravarMidia, Transcrição e Visão, gravarMensagem
// e Moderation, antes do agente. A Moderation marca as categorias e não bloqueia nada.
import { before, beforeEach, after, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../domain/test/integration/banco.ts';
import {
  criarCanal,
  eventoMensagem,
  receber,
  conversaDoLead,
  turnsDa,
  mensagensDa,
  conduzirConversa,
  MODELOS_DE_TESTE as MODELOS,
} from '../../../domain/test/integration/conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  TEXTOS_FIXOS,
  type EventoCanal,
  type EventoMensagem,
  type TurnoEmCurso,
} from '@thrust/domain';
import { rodarAgente, modeloRoteirizado, type ServicosDeEntrada } from '../../src/index.ts';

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

async function receberEPegar(evento: EventoCanal) {
  await receber(db, relogio, evento);
  await conduzirConversa(pool);
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
}

function servicos(parcial: Partial<ServicosDeEntrada> = {}) {
  const guardado = new Map<string, Uint8Array>();
  const s: ServicosDeEntrada = {
    baixarMidia: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'audio/ogg; codecs=opus' }),
    armazenamento: {
      gravar: async (chave, bytes) => void guardado.set(chave, bytes),
      ler: async (chave) => guardado.get(chave)!,
    },
    transcrever: async () => 'Quero visitar no sábado',
    descreverImagem: async () => 'Fachada de um prédio residencial',
    moderar: async () => [],
    moderarImagem: async () => [],
    ...parcial,
  };
  return { s, guardado };
}

const responde = () => modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Combinado!' } }], []]);
const AUDIO = { midia: { tipo: 'audio', waMediaId: 'media-1', mime: 'audio/ogg; codecs=opus' } } as const;
const IMAGEM = { texto: 'olha', midia: { tipo: 'imagem', waMediaId: 'media-2', mime: 'image/jpeg' } } as const;

test('o áudio é baixado, guardado e transcrito antes de o agente rodar, e o agente lê a transcrição', async () => {
  await receberEPegar(mensagem(AUDIO));
  const { s, guardado } = servicos();
  const baixar = mock.method(s, 'baixarMidia');
  const modelo = responde();
  const r = await rodarAgente({ db, modelos: MODELOS, modelo, relogio, entrada: s }, turno);
  assert.equal(r.status, 'ok');

  assert.deepEqual(baixar.mock.calls[0]!.arguments[0].waMediaId, 'media-1');
  const [chave] = [...guardado.keys()];
  assert.match(chave!, new RegExp(`^recebidas/${conversaId}/[0-9a-f-]+\\.ogg$`));
  const [m] = await mensagensDa(pool, conversaId, 'entrada');
  assert.equal(m.texto, '[áudio do lead] Quero visitar no sábado');
  const doLead = modelo.pedidos[0]!.entrada.find((i) => i.tipo === 'mensagem' && i.papel === 'user');
  assert.match(doLead && 'texto' in doLead ? doLead.texto : '', /Quero visitar no sábado/);
});

test('a imagem vai para a visão, e a descrição entra na mensagem com a legenda', async () => {
  await receberEPegar(mensagem(IMAGEM));
  const { s } = servicos({ baixarMidia: async () => ({ bytes: new Uint8Array([9]), mime: 'image/jpeg' }) });
  const descrever = mock.method(s, 'descreverImagem');
  await rodarAgente({ db, modelos: MODELOS, modelo: responde(), relogio, entrada: s }, turno);
  assert.deepEqual(descrever.mock.calls[0]!.arguments[1], 'image/jpeg');
  const [m] = await mensagensDa(pool, conversaId, 'entrada');
  assert.equal(m.texto, '[imagem do lead: Fachada de um prédio residencial] olha');
});

for (const [nome, parcial] of [
  ['o download falha', { baixarMidia: async () => Promise.reject(new Error('404')) }],
  ['a transcrição falha', { transcrever: async () => Promise.reject(new Error('arquivo inválido')) }],
  ['a transcrição vem vazia', { transcrever: async () => '  ' }],
] as [string, Partial<ServicosDeEntrada>][]) {
  test(`quando ${nome}, o lead recebe o fallback de mídia e o agente não roda`, async () => {
    await receberEPegar(mensagem(AUDIO));
    const modelo = responde();
    const r = await rodarAgente({ db, modelos: MODELOS, modelo, relogio, entrada: servicos(parcial).s }, turno);
    assert.equal(r.status, 'falhou');
    assert.equal(modelo.pedidos.length, 0);
    const saida = await mensagensDa(pool, conversaId, 'saida');
    assert.deepEqual(
      saida.map((m) => [m.origem, m.texto]),
      [['fallback', TEXTOS_FIXOS.midiaNaoAbre]],
    );
    const [turn] = await turnsDa(pool, conversaId);
    assert.match(turn.lastError, /^mídia: /);
  });
}

test('as categorias da Moderation chegam ao agente no contexto, e a mensagem não é bloqueada', async () => {
  await receberEPegar(eventoMensagem({ texto: 'texto do lead', data: relogio.agora() }));
  const { s } = servicos({ moderar: async () => ['self-harm', 'violence'] });
  const moderar = mock.method(s, 'moderar');
  const modelo = responde();
  const r = await rodarAgente({ db, modelos: MODELOS, modelo, relogio, entrada: s }, turno);
  assert.equal(r.status, 'ok');
  assert.deepEqual(moderar.mock.calls[0]!.arguments[0], 'texto do lead');
  const contexto = modelo.pedidos[0]!.entrada.at(-1);
  assert.match(contexto && 'texto' in contexto ? contexto.texto : '', /"moderacao":\["self-harm","violence"\]/);
});

test('se a Moderation falha, o turno segue sem as categorias', async () => {
  await receberEPegar(eventoMensagem({ texto: 'oi', data: relogio.agora() }));
  const { s } = servicos({ moderar: async () => Promise.reject(new Error('fora do ar')) });
  const r = await rodarAgente({ db, modelos: MODELOS, modelo: responde(), relogio, entrada: s }, turno);
  assert.equal(r.status, 'ok');
});

test('turno que a Thrust inicia pula a Moderation', async () => {
  await receberEPegar(eventoMensagem({ texto: 'oi', data: relogio.agora() }));
  await pool.query(`UPDATE "Turns" SET trigger = 'nudge' WHERE id = $1`, [turno.turnId]);
  const { s } = servicos();
  const moderar = mock.method(s, 'moderar');
  await rodarAgente({ db, modelos: MODELOS, modelo: responde(), relogio, entrada: s }, turno);
  assert.equal(moderar.mock.callCount(), 0);
});

const moderacaoDaMidia = async () =>
  (await pool.query(`SELECT moderacao, "moderadaEm" FROM "Midias"`)).rows[0] as {
    moderacao: string[];
    moderadaEm: Date | null;
  };

test('o arquivo da imagem passa pela Moderation: o resultado fica na mídia e chega ao agente com o do texto', async () => {
  await receberEPegar(mensagem(IMAGEM));
  const { s } = servicos({
    baixarMidia: async () => ({ bytes: new Uint8Array([9, 9]), mime: 'image/jpeg' }),
    moderar: async () => ['harassment'],
    moderarImagem: async () => ['violence', 'violence/graphic'],
  });
  const moderarImagem = mock.method(s, 'moderarImagem');
  const modelo = responde();
  await rodarAgente({ db, modelos: MODELOS, modelo, relogio, entrada: s }, turno);

  assert.deepEqual([...moderarImagem.mock.calls[0]!.arguments[0]], [9, 9]);
  assert.equal(moderarImagem.mock.calls[0]!.arguments[1], 'image/jpeg');
  const midia = await moderacaoDaMidia();
  assert.deepEqual(midia.moderacao, ['violence', 'violence/graphic']);
  assert.ok(midia.moderadaEm);
  const contexto = modelo.pedidos[0]!.entrada.at(-1);
  assert.match(
    contexto && 'texto' in contexto ? contexto.texto : '',
    /"moderacao":\["harassment","violence","violence\/graphic"\]/,
  );
});

test('imagem sem nada marcado fica como classificada, e o áudio não vai para a Moderation de imagem', async () => {
  await receberEPegar(mensagem(IMAGEM));
  await rodarAgente({ db, modelos: MODELOS, modelo: responde(), relogio, entrada: servicos().s }, turno);
  const midia = await moderacaoDaMidia();
  assert.deepEqual(midia.moderacao, []);
  assert.ok(midia.moderadaEm);

  await limparTabelas(pool);
  await criarCanal(pool);
  await receberEPegar(mensagem(AUDIO));
  const { s } = servicos();
  const moderarImagem = mock.method(s, 'moderarImagem');
  await rodarAgente({ db, modelos: MODELOS, modelo: responde(), relogio, entrada: s }, turno);
  assert.equal(moderarImagem.mock.callCount(), 0);
  assert.equal((await moderacaoDaMidia()).moderadaEm, null);
});

test('se a Moderation da imagem falha, o turno segue e a mídia fica sem resultado', async () => {
  await receberEPegar(mensagem(IMAGEM));
  const { s } = servicos({ moderarImagem: async () => Promise.reject(new Error('fora do ar')) });
  const r = await rodarAgente({ db, modelos: MODELOS, modelo: responde(), relogio, entrada: s }, turno);
  assert.equal(r.status, 'ok');
  const midia = await moderacaoDaMidia();
  assert.deepEqual([midia.moderacao, midia.moderadaEm], [[], null]);
  const [m] = await mensagensDa(pool, conversaId, 'entrada');
  assert.equal(m.texto, '[imagem do lead: Fachada de um prédio residencial] olha');
});

test('a falha da Moderation da imagem vira aviso, com a mídia, o turno e o motivo', async () => {
  await receberEPegar(mensagem(IMAGEM));
  const { s } = servicos({ moderarImagem: async () => Promise.reject(new Error('fora do ar')) });
  const avisos: string[] = [];
  await rodarAgente(
    { db, modelos: MODELOS, modelo: responde(), relogio, entrada: s, avisar: (a) => avisos.push(a) },
    turno,
  );
  const { id } = (await pool.query(`SELECT id FROM "Midias"`)).rows[0] as { id: string };
  assert.deepEqual(avisos, [`Moderation da imagem falhou: mídia ${id}, turno ${turno.turnId}: fora do ar`]);
});

test('sem falha da Moderation, o turno não gera aviso', async () => {
  await receberEPegar(mensagem(IMAGEM));
  const avisos: string[] = [];
  await rodarAgente(
    { db, modelos: MODELOS, modelo: responde(), relogio, entrada: servicos().s, avisar: (a) => avisos.push(a) },
    turno,
  );
  assert.deepEqual(avisos, []);
});
