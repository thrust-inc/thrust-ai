// Reconciliação da mensagem incerta (spec, "Regra de reenvio"): sem chave de idempotência na Meta,
// só reenvia o que comprovadamente não saiu e ainda é a última mensagem da conversa.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { inserirMensagemSaida } from '../fixtures.ts';
import {
  criarCanal,
  receber,
  receberTexto,
  jobsDa,
  apagarJobs,
  conversaDoLead,
  mensagensDa,
  PHONE_NUMBER_ID,
} from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  enviarMensagem,
  executarManutencao,
  registrarEventoEntrada,
  PRAZO_RECONCILIACAO_MS,
  type CanalSaida,
  type EventoStatus,
  type ResultadoEnvio,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  await apagarJobs(pool);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

function canalQue(...resultados: ResultadoEnvio[]): CanalSaida {
  const enviar = async (): Promise<ResultadoEnvio> =>
    resultados.shift() ?? { status: 'enviada', waMessageId: 'wamid.X' };
  return { enviarTexto: enviar, enviarMidia: enviar, enviarInterativa: enviar, enviarTemplate: enviar };
}

/** Uma mensagem de saída que ficou incerta agora, por timeout no envio. */
async function incerta(): Promise<string> {
  const id = await inserirMensagemSaida(pool, conversaId, 'pendente', relogio.agora());
  await enviarMensagem(db, id, { canal: canalQue({ status: 'incerta' }), relogio });
  await apagarJobs(pool);
  return id;
}

const status = (o: Partial<EventoStatus>): EventoStatus => ({
  tipo: 'status',
  phoneNumberId: PHONE_NUMBER_ID,
  waMessageId: 'wamid.SAIDA',
  status: 'enviada',
  data: relogio.agora(),
  mensagemId: null,
  codigoErro: null,
  ...o,
});

/** Um evento qualquer chega pelo webhook e é processado: o caminho dos status está vivo. */
const webhookVivo = () => receber(db, relogio, status({ waMessageId: 'wamid.DE-OUTRA-CONVERSA' }));
const mensagem = async (id: string) => (await mensagensDa(pool, conversaId, 'saida')).find((m) => m.id === id);
const jobsDeEnvio = async () => (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload);

test('a mensagem que fica incerta guarda desde quando', async () => {
  const id = await incerta();
  const m = await mensagem(id);
  assert.deepEqual([m.status, m.dataIncerta], ['incerta', T0]);
});

test('desfecho 1, o status chegou: a mensagem vira enviada, com o waMessageId, e não é reenviada', async () => {
  const id = await incerta();
  relogio.avancar(60_000);
  await receber(db, relogio, status({ mensagemId: id }));
  relogio.avancar(PRAZO_RECONCILIACAO_MS);
  await webhookVivo();
  await executarManutencao(db, relogio);
  const m = await mensagem(id);
  assert.deepEqual([m.status, m.waMessageId, m.dataIncerta], ['enviada', 'wamid.SAIDA', null]);
  assert.deepEqual(await jobsDeEnvio(), []);
});

test('antes de 5 minutos, a incerta só espera', async () => {
  const id = await incerta();
  relogio.avancar(PRAZO_RECONCILIACAO_MS - 1000);
  await webhookVivo();
  await executarManutencao(db, relogio);
  assert.equal((await mensagem(id)).status, 'incerta');
  assert.deepEqual(await jobsDeEnvio(), []);
});

test('desfecho 2, sem status em 5 minutos e ainda a última da conversa: volta para pendente e é reenviada', async () => {
  const id = await incerta();
  relogio.avancar(PRAZO_RECONCILIACAO_MS + 1000);
  await webhookVivo();
  await executarManutencao(db, relogio);
  const m = await mensagem(id);
  assert.deepEqual([m.status, m.dataIncerta, m.tentativas], ['pendente', null, 1]);
  assert.deepEqual(await jobsDeEnvio(), [{ mensagemId: id }]);
});

test('desfecho 3, outra mensagem já saiu depois: vira falhou e não é reenviada', async () => {
  const id = await incerta();
  relogio.avancar(1000);
  await inserirMensagemSaida(pool, conversaId, 'enviada', relogio.agora());
  relogio.avancar(PRAZO_RECONCILIACAO_MS + 1000);
  await webhookVivo();
  await executarManutencao(db, relogio);
  const m = await mensagem(id);
  assert.deepEqual([m.status, m.codigoErro, m.dataIncerta], ['falhou', 'sem_confirmacao', null]);
  assert.deepEqual(await jobsDeEnvio(), []);
});

test('desfecho 4, caminho dos status parado: sem evento depois do prazo, a incerta espera', async () => {
  const id = await incerta();
  relogio.avancar(60_000);
  await webhookVivo(); // chegou antes do prazo da mensagem: não prova nada
  relogio.avancar(PRAZO_RECONCILIACAO_MS);
  await executarManutencao(db, relogio);
  assert.equal((await mensagem(id)).status, 'incerta');
  assert.deepEqual(await jobsDeEnvio(), []);
});

test('desfecho 4, evento recebido e ainda sem processar: a incerta espera', async () => {
  const id = await incerta();
  relogio.avancar(PRAZO_RECONCILIACAO_MS + 1000);
  await webhookVivo();
  await registrarEventoEntrada(db, [status({ mensagemId: id })], relogio); // o status dela pode estar aqui
  await apagarJobs(pool);
  await executarManutencao(db, relogio);
  assert.equal((await mensagem(id)).status, 'incerta');
  assert.deepEqual(await jobsDeEnvio(), []);
});

test('a lease vencida também marca desde quando a mensagem está incerta', async () => {
  const id = await inserirMensagemSaida(pool, conversaId, 'enviando', relogio.agora());
  await pool.query(`UPDATE "Mensagens" SET "lockedUntil" = $2 WHERE id = $1`, [id, new Date(T0.getTime() + 60_000)]);
  relogio.avancar(61_000);
  await executarManutencao(db, relogio);
  const m = await mensagem(id);
  assert.deepEqual([m.status, m.dataIncerta], ['incerta', relogio.agora()]);
});

test('o status que chega depois do reenvio agendado cancela o reenvio', async () => {
  const id = await incerta();
  relogio.avancar(PRAZO_RECONCILIACAO_MS + 1000);
  await webhookVivo();
  await executarManutencao(db, relogio); // voltou para pendente
  await receber(db, relogio, status({ mensagemId: id, status: 'entregue' }));
  const m = await mensagem(id);
  assert.deepEqual([m.status, m.waMessageId, m.statusEntrega], ['enviada', 'wamid.SAIDA', 'entregue']);
});

test('a incerta reenviada 5 vezes sem confirmação termina em falhou', async () => {
  const id = await incerta();
  await pool.query(`UPDATE "Mensagens" SET tentativas = 4 WHERE id = $1`, [id]);
  relogio.avancar(PRAZO_RECONCILIACAO_MS + 1000);
  await webhookVivo();
  await executarManutencao(db, relogio);
  const m = await mensagem(id);
  assert.deepEqual([m.status, m.codigoErro], ['falhou', 'sem_confirmacao']);
});
