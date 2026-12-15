// Aceite da etapa 2: conversa ponta a ponta no simulador, com as tasks reais do worker,
// o adaptador do simulador e o modelo falso no lugar da OpenAI.
import { before, beforeEach, after, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../../packages/domain/test/integration/banco.ts';
import { criarDb, relogioFixo, registrarEventoEntrada, CTX_SISTEMA } from '@thrust/domain';
import { criarCanalSimulador, payloadSimulador, PHONE_NUMBER_ID_SIMULADOR } from '@thrust/channel';
import { modeloRoteirizado, type Modelo, type ModeloRoteirizado } from '@thrust/agent';
import { criarTasks } from '../../src/tasks/index.ts';
import { drenar, helpersFalsos } from './apoio.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const TELEFONE = '5511988887777';
const USO = { tokensEntrada: 10, tokensSaida: 10, tokensCacheLido: 0, tokensCacheGravado: 0 };
// Os jobs sem run_at usam o now() do banco: o relógio do teste fica à frente do relógio real.
const T0 = new Date(Math.ceil(Date.now() / 1000) * 1000 + 3600_000);
let relogio: ReturnType<typeof relogioFixo>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  relogio = relogioFixo(T0);
  await db
    .cliente(CTX_SISTEMA)
    .waAccounts.create({ data: { wabaId: 'simulador', phoneNumberId: PHONE_NUMBER_ID_SIMULADOR } });
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

function respondeOi(): ModeloRoteirizado {
  return modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Oi! Como posso ajudar?' } }], []], {
    nome: 'modelo-falso',
    uso: USO,
  });
}

function montar(workerId: string, modelo: Modelo) {
  const canal = criarCanalSimulador();
  const enviarTexto = mock.method(canal, 'enviarTexto');
  const digitando = mock.method(canal, 'digitando');
  const tasks = criarTasks({ db, relogio, canal, modelo, workerId });
  return { canal, tasks, enviarTexto, digitando };
}

async function leadEscreve(texto: string) {
  await registrarEventoEntrada(
    db,
    payloadSimulador({ telefone: TELEFONE, nome: 'Marina', texto, data: relogio.agora() }),
    relogio,
  );
}

async function mensagens(direcao: 'entrada' | 'saida') {
  return db
    .cliente(CTX_SISTEMA)
    .mensagens.findMany({ where: { direcao }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
}

test('o worker registra as tasks do pipeline e do crontab', () => {
  const { tasks } = montar('A', respondeOi());
  assert.deepEqual(Object.keys(tasks).sort(), [
    'agendador',
    'buscarAnuncio',
    'buscarMidia',
    'enviarConvite',
    'enviarEventoMeta',
    'enviarMensagem',
    'manutencao',
    'ping',
    'processarEvento',
    'rodarTurno',
    'sincronizarAnuncios',
    'sincronizarTemplates',
  ]);
});

test('aceite: 3 mensagens seguidas no simulador recebem 1 resposta', async () => {
  const modelo = respondeOi();
  const w = montar('A', modelo);

  await leadEscreve('oi');
  await drenar(db, w.tasks, relogio);
  relogio.avancar(1500);
  await leadEscreve('vi o anúncio do apartamento');
  await drenar(db, w.tasks, relogio);
  relogio.avancar(1500);
  await leadEscreve('ainda tem unidade?');
  await drenar(db, w.tasks, relogio);
  assert.equal(modelo.pedidos.length, 0, 'o debounce segura o turno');

  relogio.avancar(5000);
  const executadas = await drenar(db, w.tasks, relogio);
  assert.deepEqual(executadas, ['rodarTurno', 'enviarMensagem']);

  assert.equal(w.enviarTexto.mock.callCount(), 1);
  assert.equal(w.enviarTexto.mock.calls[0]!.arguments[0].texto, 'Oi! Como posso ajudar?');
  assert.equal(w.digitando.mock.callCount(), 1, 'o indicador sai no início do turno do agente');
  const historico = JSON.stringify(modelo.pedidos[0]!.entrada);
  for (const texto of ['oi', 'vi o anúncio do apartamento', 'ainda tem unidade?']) assert.ok(historico.includes(texto));

  const saida = await mensagens('saida');
  assert.deepEqual(
    saida.map((m) => [m.origem, m.status]),
    [['agente', 'enviada']],
  );
});

test('aceite: matar o worker no meio do turno não perde nem duplica a resposta', async () => {
  // Worker A trava na chamada ao modelo, como um processo que parou de responder.
  let liberarA!: () => void;
  const travado = new Promise<void>((r) => (liberarA = r));
  let chamouA!: () => void;
  const aChamouModelo = new Promise<void>((r) => (chamouA = r));
  const roteiroA = respondeOi();
  const modeloA: Modelo = {
    ...roteiroA,
    async gerar(pedido, opcoes) {
      chamouA();
      await travado;
      return roteiroA.gerar(pedido, opcoes);
    },
  };
  const a = montar('A', modeloA);
  const b = montar('B', respondeOi());

  await leadEscreve('oi, quero saber do apartamento');
  await drenar(db, b.tasks, relogio); // processarEvento
  relogio.avancar(5000);
  const conversa = await db.cliente(CTX_SISTEMA).conversas.findFirstOrThrow();
  await pool.query(`DELETE FROM graphile_worker._private_jobs`); // A pega o job de rodarTurno
  const turnoA = a.tasks.rodarTurno!({ conversaId: conversa.id }, helpersFalsos());
  await aChamouModelo;

  // A lease de A vence, a manutenção devolve o Turn, e B responde.
  relogio.avancar(91_000);
  await b.tasks.manutencao!({}, helpersFalsos());
  await drenar(db, b.tasks, relogio);
  assert.equal(b.enviarTexto.mock.callCount(), 1);

  // A acorda: perdeu o Turn, então não grava nem envia nada.
  liberarA();
  await turnoA;
  await drenar(db, a.tasks, relogio);
  assert.equal(a.enviarTexto.mock.callCount(), 0);

  const saida = await mensagens('saida');
  assert.deepEqual(
    saida.map((m) => [m.origem, m.status]),
    [['agente', 'enviada']],
  );
  const [turn] = await db.cliente(CTX_SISTEMA).turns.findMany();
  assert.equal(turn!.status, 'ok');
  assert.equal(turn!.lockedBy, 'B');
});

test('o indicador de digitação não sai quando o Controle pula o turno (A3)', async () => {
  const modelo = respondeOi();
  const w = montar('A', modelo);
  await leadEscreve('oi');
  await drenar(db, w.tasks, relogio);
  await db.cliente(CTX_SISTEMA).conversas.updateMany({ data: { status: 'com_humano' } });

  relogio.avancar(5000);
  await drenar(db, w.tasks, relogio);
  assert.equal(w.digitando.mock.callCount(), 0);
  assert.equal(modelo.pedidos.length, 0, 'em com_humano, o agente não é chamado');
  assert.equal(w.enviarTexto.mock.callCount(), 0);
  assert.equal((await mensagens('entrada')).length, 1, 'a mensagem fica gravada para o CHAT');
});

test('no portão de triagem, o "digitando" só sai quando o lead vai receber alguma coisa (A46)', async () => {
  const w = montar('A', respondeOi());
  await db
    .cliente(CTX_SISTEMA)
    .waAccounts.updateMany({ data: { portao: true, perguntaPortao: 'Você procura para morar ou para investir?' } });
  const recebidas = [];
  for (let i = 0; i < 3; i++) {
    await leadEscreve('oi');
    await drenar(db, w.tasks, relogio);
    relogio.avancar(5000);
    await drenar(db, w.tasks, relogio);
    recebidas.push([w.enviarTexto.mock.callCount(), w.digitando.mock.callCount()]);
  }
  // A pergunta, a reformulação e o silêncio.
  assert.deepEqual(recebidas, [
    [1, 1],
    [2, 2],
    [2, 2],
  ]);
});

test('o abortSignal do desligamento devolve o Turn para pendente', async () => {
  const controle = new AbortController();
  let chamou!: () => void;
  const chamouModelo = new Promise<void>((r) => (chamou = r));
  const modelo: Modelo = {
    ...respondeOi(),
    gerar: (_pedido, opcoes) =>
      new Promise((_, rejeitar) => {
        chamou();
        opcoes.signal?.addEventListener('abort', () => rejeitar(opcoes.signal?.reason));
      }),
  };
  const w = montar('A', modelo);
  await leadEscreve('oi');
  await drenar(db, w.tasks, relogio);
  relogio.avancar(5000);
  const conversa = await db.cliente(CTX_SISTEMA).conversas.findFirstOrThrow();
  await pool.query(`DELETE FROM graphile_worker._private_jobs`);

  const turno = w.tasks.rodarTurno!({ conversaId: conversa.id }, helpersFalsos(controle.signal));
  await chamouModelo;
  controle.abort(new Error('SIGTERM'));
  await turno;

  const [turn] = await db.cliente(CTX_SISTEMA).turns.findMany();
  assert.equal(turn!.status, 'pendente');
  assert.equal((await mensagens('saida')).length, 0);
});
