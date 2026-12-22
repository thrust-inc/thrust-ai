// Mensagem com opções (botões ou lista): do responder ao canal, e o clique de volta ao objetivo.
import { before, beforeEach, after, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarCanal,
  conduzirConversa,
  receberTexto,
  conversaDoLead,
  mensagensDa,
  MODELOS_DE_TESTE,
  PHONE_NUMBER_ID,
  TELEFONE_LEAD,
} from '../conversa.ts';
import { ctxAdmin } from '../painel/apoio.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  responder,
  enviarMensagem,
  montarOpcoes,
  lerRespostas,
  modeloDaConversa,
  obterHistoricoConversa,
  obterConversa,
  obterConversaDoLead,
  registrarCliquesDoTurno,
  CTX_AGENTE,
  type CanalSaida,
  type ResultadoEnvio,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const definicao = MODELOS_DE_TESTE.get('teste')!.definicao;
const moradia = montarOpcoes(definicao.objetivos.find((o) => o.chave === 'moradia')!);
assert.ok(moradia.ok);
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let turno: TurnoEmCurso;

async function novoTurno() {
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
}

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'Marina');
  await conduzirConversa(pool);
  conversaId = (await conversaDoLead(pool)).id;
  await novoTurno();
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

test('responder com opções grava a mensagem com elas, e a SAÍDA a envia como mensagem interativa', async () => {
  const r = await responder(db, turno, { texto: 'Onde você mora hoje?', opcoes: moradia.opcoes }, relogio);
  assert.ok(r.ok);
  const [mensagem] = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(mensagem.opcoes, moradia.opcoes);

  const enviada: ResultadoEnvio = { status: 'enviada', waMessageId: 'wamid.1' };
  const canal: CanalSaida = {
    enviarTexto: async () => enviada,
    enviarMidia: async () => enviada,
    enviarTemplate: async () => enviada,
    enviarInterativa: async () => enviada,
  };
  const interativa = mock.method(canal, 'enviarInterativa');
  const texto = mock.method(canal, 'enviarTexto');
  await enviarMensagem(db, mensagem.id, { canal, relogio });
  assert.equal(texto.mock.callCount(), 0);
  assert.equal(interativa.mock.callCount(), 1);
  const envio = interativa.mock.calls[0]!.arguments[0];
  assert.equal(envio.texto, 'Onde você mora hoje?');
  assert.equal(envio.formato, 'botoes');
  assert.deepEqual(envio.itens, moradia.opcoes.itens);
});

test('texto acima do limite do corpo da mensagem interativa é recusado, e nada é gravado', async () => {
  const r = await responder(db, turno, { texto: 'a'.repeat(1025), opcoes: moradia.opcoes }, relogio);
  assert.ok(!r.ok);
  assert.equal(r.codigo, 'parametro_invalido');
  assert.match(r.orientacao, /1024/);
  assert.deepEqual(await mensagensDa(pool, conversaId, 'saida'), []);
});

test('o clique do lead chega com o id da opção, e o DOMAIN registra a resposta sem interpretar o texto', async () => {
  await pool.query(`UPDATE "Turns" SET status = 'ok', "lockedUntil" = NULL WHERE id = $1`, [turno.turnId]);
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'Moro de aluguel', { opcaoId: 'moradia:aluguel' });
  const [, clique] = await mensagensDa(pool, conversaId, 'entrada');
  assert.equal(clique.opcaoId, 'moradia:aluguel');
  await novoTurno();

  const conduzido = (await modeloDaConversa(db.cliente(CTX_AGENTE), conversaId, MODELOS_DE_TESTE))!;
  const registrados = await registrarCliquesDoTurno(db, turno, conduzido, relogio);
  assert.deepEqual(registrados, ['moradia']);
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), conversaId), { moradia: 'aluguel' });
});

test('clique com id que não é de opção, ou de valor que não existe, não registra nada', async () => {
  await pool.query(`UPDATE "Turns" SET status = 'ok', "lockedUntil" = NULL WHERE id = $1`, [turno.turnId]);
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'Quero um horário', { opcaoId: 'Quero um horário' });
  await receberTexto(db, relogio, 'Hotel', { opcaoId: 'moradia:hotel', waMessageId: 'wamid.outro' });
  await novoTurno();
  const conduzido = (await modeloDaConversa(db.cliente(CTX_AGENTE), conversaId, MODELOS_DE_TESTE))!;
  assert.deepEqual(await registrarCliquesDoTurno(db, turno, conduzido, relogio), []);
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), conversaId), {});
});

test('o histórico que vai ao modelo mostra as opções enviadas e o que foi escolhido nelas', async () => {
  await responder(db, turno, { texto: 'Onde você mora hoje?', opcoes: moradia.opcoes }, relogio);
  await pool.query(`UPDATE "Turns" SET status = 'ok', "lockedUntil" = NULL WHERE id = $1`, [turno.turnId]);
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'Moro de aluguel', { opcaoId: 'moradia:aluguel' });
  const textos = (await obterHistoricoConversa(db, conversaId)).map((m) => m.texto);
  assert.deepEqual(textos, [
    'Marina',
    'Onde você mora hoje?\n[opções enviadas em botões: Moro de aluguel | Moro com a família | Moro em casa própria]',
    'Moro de aluguel\n[o lead tocou nesta opção]',
  ]);
});

test('o chat do painel e o simulador leem as opções enviadas e a opção em que o lead tocou', async () => {
  await responder(db, turno, { texto: 'Onde você mora hoje?', opcoes: moradia.opcoes }, relogio);
  await pool.query(`UPDATE "Turns" SET status = 'ok', "lockedUntil" = NULL WHERE id = $1`, [turno.turnId]);
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'Moro de aluguel', { opcaoId: 'moradia:aluguel' });
  const esperado = [
    [null, null],
    [moradia.opcoes, null],
    [null, 'moradia:aluguel'],
  ];

  const doLead = await obterConversaDoLead(db, { phoneNumberId: PHONE_NUMBER_ID, telefone: TELEFONE_LEAD });
  assert.deepEqual(
    doLead?.mensagens.map((m) => [m.opcoes, m.opcaoId]),
    esperado,
  );
  const doPainel = await obterConversa(db, await ctxAdmin(db, relogio), conversaId, relogio);
  assert.deepEqual(
    doPainel?.mensagens.map((m) => [m.opcoes, m.opcaoId]),
    esperado,
  );
});
