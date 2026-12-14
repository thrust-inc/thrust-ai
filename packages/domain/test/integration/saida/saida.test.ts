import { before, beforeEach, after, test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarCanal,
  receberTexto,
  jobsDa,
  apagarJobs,
  conversaDoLead,
  mensagensDa,
  PHONE_NUMBER_ID,
  TELEFONE_LEAD,
} from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  responder,
  enviarMensagem,
  type CanalSaida,
  type ResultadoEnvio,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let turno: TurnoEmCurso;

/** Canal falso: devolve os resultados roteirizados, e depois sempre enviada. */
function canalFalso(...resultados: ResultadoEnvio[]) {
  let n = 0;
  const enviar = async (): Promise<ResultadoEnvio> =>
    resultados.shift() ?? { status: 'enviada', waMessageId: `wamid.saida.${++n}` };
  const canal: CanalSaida = { enviarTexto: enviar, enviarMidia: enviar, enviarTemplate: enviar };
  return { canal, enviarTexto: mock.method(canal, 'enviarTexto') };
}

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi');
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function duasRespostas() {
  const r1 = await responder(db, turno, { texto: 'primeira' }, relogio);
  relogio.avancar(1000);
  const r2 = await responder(db, turno, { texto: 'segunda' }, relogio);
  assert.ok(r1.ok && r2.ok);
  await apagarJobs(pool);
  return [r1.mensagemId, r2.mensagemId] as const;
}

test('o retorno de responder diz ao modelo que a mensagem foi enviada e que o turno pode terminar (A27)', async () => {
  const r = await responder(db, turno, { texto: 'Oi! Como posso te chamar?' }, relogio);
  assert.ok(r.ok);
  assert.match(r.orientacao, /enviada ao lead/);
  assert.match(r.orientacao, /não repita/i);
  assert.match(r.orientacao, /termine o turno/i);
});

test('duas mensagens do mesmo turno saem na ordem, mesmo com os jobs fora de ordem', async () => {
  const [, segunda] = await duasRespostas();
  const { canal, enviarTexto } = canalFalso();
  await enviarMensagem(db, segunda, { canal, relogio }); // o job da segunda roda primeiro
  await enviarMensagem(db, segunda, { canal, relogio });

  assert.deepEqual(
    enviarTexto.mock.calls.map((c) => c.arguments[0].texto),
    ['primeira', 'segunda'],
  );
  const primeiraChamada = enviarTexto.mock.calls[0]!.arguments[0];
  assert.equal(primeiraChamada.phoneNumberId, PHONE_NUMBER_ID);
  assert.equal(primeiraChamada.destino.telefone, TELEFONE_LEAD);
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => [m.status, m.waMessageId]),
    [
      ['enviada', 'wamid.saida.1'],
      ['enviada', 'wamid.saida.2'],
    ],
  );
  assert.equal(primeiraChamada.mensagemId, saida[0].id, 'o id da linha vai para biz_opaque_callback_data');
});

test('ao concluir um envio, a próxima pendente da conversa é enfileirada (A1)', async () => {
  const [primeira, segunda] = await duasRespostas();
  await enviarMensagem(db, primeira, { canal: canalFalso().canal, relogio });
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: segunda }],
  );
});

test('com outra mensagem enviando na conversa, o job termina sem enviar', async () => {
  const [primeira, segunda] = await duasRespostas();
  await pool.query(`UPDATE "Mensagens" SET status = 'enviando', "lockedUntil" = $2 WHERE id = $1`, [
    primeira,
    new Date(relogio.agora().getTime() + 60_000),
  ]);
  const { canal, enviarTexto } = canalFalso();
  await enviarMensagem(db, segunda, { canal, relogio });
  assert.equal(enviarTexto.mock.callCount(), 0);
});

for (const resultado of [
  { status: 'falhou', codigoErro: '131026' },
  { status: 'incerta' },
] satisfies ResultadoEnvio[]) {
  test(`mensagem ${resultado.status} não segura as seguintes`, async () => {
    const [primeira, segunda] = await duasRespostas();
    const { canal, enviarTexto } = canalFalso(resultado);
    await enviarMensagem(db, primeira, { canal, relogio });
    const [jobDaSegunda] = await jobsDa(pool, 'enviarMensagem');
    assert.deepEqual(jobDaSegunda?.payload, { mensagemId: segunda });
    await enviarMensagem(db, segunda, { canal, relogio });

    assert.equal(enviarTexto.mock.callCount(), 2);
    const saida = await mensagensDa(pool, conversaId, 'saida');
    assert.deepEqual(
      saida.map((m) => m.status),
      [resultado.status, 'enviada'],
    );
    if (resultado.status === 'falhou') assert.equal(saida[0].codigoErro, '131026');
  });
}

test('responder grava se a conversa é real no turno do lead, e sem o campo a marca fica como está (A45)', async () => {
  const marca = async () => (await conversaDoLead(pool)).conversaReal;
  assert.equal(await marca(), false);
  assert.ok((await responder(db, turno, { texto: 'Como posso te chamar?' }, relogio)).ok);
  assert.equal(await marca(), false);
  assert.ok((await responder(db, turno, { texto: 'Legal!', conversaReal: true }, relogio)).ok);
  assert.equal(await marca(), true);
  assert.ok((await responder(db, turno, { texto: 'Certo.' }, relogio)).ok);
  assert.equal(await marca(), true);
  // O false não apaga a marca que o próprio turno gravou (A47); no turno seguinte, apaga.
  assert.ok((await responder(db, turno, { texto: 'Entendi.', conversaReal: false }, relogio)).ok);
  assert.equal(await marca(), true);
  await pool.query(`UPDATE "Conversas" SET "turnoConversaReal" = gen_random_uuid()`);
  assert.ok((await responder(db, turno, { texto: 'Até mais.', conversaReal: false }, relogio)).ok);
  assert.equal(await marca(), false);
});

test('no turno de nudge, responder não muda a marca de conversa real (A45)', async () => {
  await pool.query(`UPDATE "Conversas" SET "conversaReal" = true WHERE id = $1`, [conversaId]);
  await pool.query(`UPDATE "Turns" SET trigger = 'nudge' WHERE id = $1`, [turno.turnId]);
  assert.ok((await responder(db, turno, { texto: 'Oi! Ainda procura?', conversaReal: false }, relogio)).ok);
  assert.equal((await conversaDoLead(pool)).conversaReal, true);
});

test('janela fechada bloqueia o envio: a mensagem fica falhou, sem chamar o canal', async () => {
  const [primeira] = await duasRespostas();
  relogio.avancar(24 * 3600_000);
  const { canal, enviarTexto } = canalFalso();
  await enviarMensagem(db, primeira, { canal, relogio });
  assert.equal(enviarTexto.mock.callCount(), 0);
  const [m] = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(m.status, 'falhou');
  assert.equal(m.codigoErro, 'janela_fechada');
});

test('opt-out bloqueia mensagem iniciada pela Thrust', async () => {
  // Turno de nudge: a mensagem que ele grava é iniciativa da Thrust.
  await pool.query(`UPDATE "Turns" SET trigger = 'nudge' WHERE id = $1`, [turno.turnId]);
  const r = await responder(db, turno, { texto: 'oi, ainda tem interesse?' }, relogio);
  assert.ok(r.ok);
  await pool.query(`UPDATE "Conversas" SET "dataOptOut" = $2 WHERE id = $1`, [conversaId, relogio.agora()]);

  const { canal, enviarTexto } = canalFalso();
  await enviarMensagem(db, r.mensagemId, { canal, relogio });
  assert.equal(enviarTexto.mock.callCount(), 0);
  const [m] = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(m.status, 'falhou');
  assert.equal(m.codigoErro, 'opt_out');
});

test('depois do opt-out, a resposta a uma mensagem do lead ainda sai', async () => {
  await pool.query(`UPDATE "Conversas" SET "dataOptOut" = $2 WHERE id = $1`, [conversaId, T0]);
  const r = await responder(db, turno, { texto: 'claro, te explico' }, relogio);
  assert.ok(r.ok);
  const { canal, enviarTexto } = canalFalso();
  await enviarMensagem(db, r.mensagemId, { canal, relogio });
  assert.equal(enviarTexto.mock.callCount(), 1);
});

// --- Erro passageiro: a SAÍDA repete ---

const PASSAGEIRO = { status: 'repetir', codigoErro: '130429', esperaMinimaMs: 0 } satisfies ResultadoEnvio;

test('erro passageiro devolve a mensagem para pendente e agenda a repetição', async () => {
  const [primeira] = await duasRespostas();
  const { canal } = canalFalso(PASSAGEIRO);
  await enviarMensagem(db, primeira, { canal, relogio });

  const [m] = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(m.status, 'pendente');
  assert.equal(m.tentativas, 1);
  assert.equal(m.codigoErro, '130429');
  assert.equal(m.lockedUntil, null);
  const quando = new Date(relogio.agora().getTime() + 1000);
  assert.deepEqual(m.proximaTentativaEm, quando);
  const jobs = await jobsDa(pool, 'enviarMensagem');
  assert.deepEqual(
    jobs.map((j) => [j.payload, j.run_at]),
    [[{ mensagemId: primeira }, quando]],
  );
});

test('a mensagem que espera a repetição segura as seguintes, para a ordem não mudar', async () => {
  const [primeira, segunda] = await duasRespostas();
  const { canal, enviarTexto } = canalFalso(PASSAGEIRO);
  await enviarMensagem(db, primeira, { canal, relogio });
  await enviarMensagem(db, segunda, { canal, relogio }); // job da segunda, antes da hora da repetição
  assert.equal(enviarTexto.mock.callCount(), 1);

  relogio.avancar(1000);
  await enviarMensagem(db, primeira, { canal, relogio });
  await enviarMensagem(db, segunda, { canal, relogio });
  assert.deepEqual(
    enviarTexto.mock.calls.map((c) => c.arguments[0].texto),
    ['primeira', 'primeira', 'segunda'],
  );
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => [m.status, m.codigoErro]),
    [
      ['enviada', null],
      ['enviada', null],
    ],
  );
});

test('o limite por par de números (131056) espera pelo menos 6 s', async () => {
  const [primeira] = await duasRespostas();
  const { canal } = canalFalso({ status: 'repetir', codigoErro: '131056', esperaMinimaMs: 6000 });
  await enviarMensagem(db, primeira, { canal, relogio });
  const [m] = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(m.proximaTentativaEm, new Date(relogio.agora().getTime() + 6000));
});

test('a espera cresce a cada repetição, e a 5ª tentativa que falha termina em falhou', async () => {
  const [primeira, segunda] = await duasRespostas();
  const { canal, enviarTexto } = canalFalso(...Array.from({ length: 5 }, () => PASSAGEIRO));
  const esperas: number[] = [];
  for (let i = 0; i < 4; i++) {
    await enviarMensagem(db, primeira, { canal, relogio });
    const [m] = await mensagensDa(pool, conversaId, 'saida');
    assert.equal(m.status, 'pendente', `tentativa ${i + 1}`);
    const espera = m.proximaTentativaEm.getTime() - relogio.agora().getTime();
    esperas.push(espera);
    relogio.avancar(espera);
  }
  assert.deepEqual(esperas, [1000, 4000, 16_000, 64_000]);

  await apagarJobs(pool);
  await enviarMensagem(db, primeira, { canal, relogio }); // 5ª tentativa
  assert.equal(enviarTexto.mock.callCount(), 5);
  const [m] = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(m.status, 'falhou');
  assert.equal(m.codigoErro, '130429');
  assert.equal(m.proximaTentativaEm, null);
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: segunda }],
  );
});

// --- Mídia do produto ---

async function mensagemComMidia(tipo: string, storageKey: string | null) {
  const r = await responder(db, turno, { texto: 'Planta do 2 dormitórios' }, relogio);
  assert.ok(r.ok);
  await pool.query(
    `INSERT INTO "Midias" (id, direcao, "mensagemId", tipo, mime, "storageKey", descricao, "updatedAt")
     VALUES (gen_random_uuid(), 'enviada', $1, $2, 'image/jpeg', $3, 'Planta do 2 dormitórios', now())`,
    [r.mensagemId, tipo, storageKey],
  );
  return r.mensagemId;
}

test('a mensagem com mídia do produto sai como arquivo, por link assinado, com a descrição na legenda', async () => {
  const id = await mensagemComMidia('imagem', 'produtos/aurora/planta-2d.jpg');
  const { canal, enviarTexto } = canalFalso();
  const enviarMidia = mock.method(canal, 'enviarMidia');
  const urlDaMidia = mock.fn(async (chave: string) => `https://spaces.exemplo/${chave}?assinatura=1`);
  await enviarMensagem(db, id, { canal, relogio, urlDaMidia });

  assert.equal(enviarTexto.mock.callCount(), 0);
  const envio = enviarMidia.mock.calls[0]!.arguments[0];
  assert.deepEqual(
    { tipo: envio.tipo, link: envio.link, legenda: envio.legenda, mensagemId: envio.mensagemId },
    {
      tipo: 'imagem',
      link: 'https://spaces.exemplo/produtos/aurora/planta-2d.jpg?assinatura=1',
      legenda: 'Planta do 2 dormitórios',
      mensagemId: id,
    },
  );
  const [m] = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(m.status, 'enviada');
});

test('sem arquivo no storage, ou sem storage configurado, a mídia sai como texto com a descrição', async () => {
  const semArquivo = await mensagemComMidia('imagem', null);
  const { canal, enviarTexto } = canalFalso();
  const enviarMidia = mock.method(canal, 'enviarMidia');
  await enviarMensagem(db, semArquivo, { canal, relogio, urlDaMidia: async () => 'https://x' });
  relogio.avancar(1000);
  const semStorage = await mensagemComMidia('imagem', 'produtos/aurora/planta-2d.jpg');
  await enviarMensagem(db, semStorage, { canal, relogio });
  assert.equal(enviarMidia.mock.callCount(), 0);
  assert.deepEqual(
    enviarTexto.mock.calls.map((c) => c.arguments[0].texto),
    ['Planta do 2 dormitórios', 'Planta do 2 dormitórios'],
  );
});
