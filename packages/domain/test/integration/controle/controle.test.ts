import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarCanal,
  conduzirConversa,
  receberTexto,
  jobsDa,
  apagarJobs,
  conversaDoLead,
  turnsDa,
  mensagensDa,
  MODELOS_DE_TESTE,
} from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  controlarTurno,
  obterHistoricoConversa,
  TEXTOS_FIXOS,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** Recebe a mensagem, espera o debounce, pega o Turn e roda o Controle. */
async function turnoCom(texto: string, opcoes: { agentePausado?: boolean; semModelo?: boolean } = {}) {
  await receberTexto(db, relogio, texto);
  if (!opcoes.semModelo) await conduzirConversa(pool);
  const conversa = await conversaDoLead(pool);
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId: conversa.id, workerId: 'A', relogio });
  assert.ok(pego);
  const turno: TurnoEmCurso = { turnId: pego.id, workerId: 'A' };
  return {
    turno,
    conversaId: conversa.id as string,
    decisao: await controlarTurno(db, turno, relogio, {
      modelos: MODELOS_DE_TESTE,
      ...(opcoes.agentePausado ? { agentePausado: true } : {}),
    }),
  };
}

async function avisosSistema(conversaId: string) {
  return (await mensagensDa(pool, conversaId, 'saida')).filter((m) => m.origem === 'sistema');
}

// ---------- Estado da conversa ----------

test('em com_humano, o agente não é chamado e a conversa continua com_humano', async () => {
  await receberTexto(db, relogio, 'oi');
  const conversa = await conversaDoLead(pool);
  await pool.query(`UPDATE "Conversas" SET status = 'com_humano', "nudgesEnviados" = 2 WHERE id = $1`, [conversa.id]);
  await pool.query(`UPDATE "Turns" SET status = 'ok'`);

  relogio.avancar(60_000);
  const { turno, conversaId, decisao } = await turnoCom('vocês ainda estão aí?');
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'com_humano' });
  const c = await conversaDoLead(pool);
  assert.equal(c.status, 'com_humano', 'só o botão "devolver ao agente" tira desse estado');
  assert.equal(c.nudgesEnviados, 0, 'retomarConversa roda em toda mensagem do lead');
  const turn = (await turnsDa(pool, conversaId)).find((t) => t.id === turno.turnId);
  assert.equal(turn.status, 'ok', 'o turno pulado termina sem erro');
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
  assert.equal((await mensagensDa(pool, conversaId, 'entrada')).length, 2, 'a mensagem fica gravada para o CHAT');
});

test('conversa encerrada volta para ativa e limpa sem_resposta quando o lead escreve', async () => {
  await receberTexto(db, relogio, 'oi');
  const conversa = await conversaDoLead(pool);
  await pool.query(
    `UPDATE "Conversas" SET status = 'encerrada', "motivoParada" = 'sem_resposta', "dataParada" = $2, "nudgesEnviados" = 3 WHERE id = $1`,
    [conversa.id, T0],
  );
  await pool.query(`UPDATE "Turns" SET status = 'ok'`);

  relogio.avancar(3 * 24 * 3600_000);
  const { decisao } = await turnoCom('voltei, ainda tem unidade?');
  assert.equal(decisao.acao, 'agente');
  const c = await conversaDoLead(pool);
  assert.equal(c.status, 'ativa');
  assert.equal(c.motivoParada, null);
  assert.equal(c.nudgesEnviados, 0);
});

test('o Controle devolve a última mensagem do lead, para o indicador de digitação', async () => {
  const { decisao } = await turnoCom('oi');
  assert.equal(decisao.acao, 'agente');
  const [m] = await mensagensDa(pool, (await conversaDoLead(pool)).id, 'entrada');
  assert.equal(decisao.acao === 'agente' && decisao.ultimaMensagemLead?.waMessageId, m.waMessageId);
});

// ---------- Limite por conversa ----------

async function inserirMensagensAntigas(conversaId: string, n: number, inicio: Date) {
  for (let i = 0; i < n; i++) {
    const data = new Date(inicio.getTime() + i * 1000);
    await pool.query(
      `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, "waMessageId", "dataWhatsapp", "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, 'entrada', 'lead', $2, $3, $4, $4, $4)`,
      [conversaId, `msg ${i}`, `wamid.antiga.${i}`, data],
    );
  }
}

test('a 31ª mensagem na hora gera um único aviso com origem sistema (A16) e o turno não roda', async () => {
  await receberTexto(db, relogio, 'primeira');
  const conversa = await conversaDoLead(pool);
  await pool.query(`UPDATE "Turns" SET status = 'ok'`);
  await inserirMensagensAntigas(conversa.id, 29, new Date(T0.getTime() + 60_000)); // 30 na última hora
  relogio.avancar(30 * 60_000);
  await apagarJobs(pool);

  const { decisao } = await turnoCom('31ª');
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'limite_conversa' });
  const avisos = await avisosSistema(conversa.id);
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].texto, TEXTOS_FIXOS.limiteConversa);
  assert.equal(avisos[0].status, 'pendente');
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: avisos[0].id }],
  );

  relogio.avancar(1000);
  const segunda = await turnoCom('32ª');
  assert.deepEqual(segunda.decisao, { acao: 'pular', motivo: 'limite_conversa' });
  assert.equal((await avisosSistema(conversa.id)).length, 1, 'o aviso sai uma vez');
});

test('quando a contagem da última hora cai abaixo do limite, o agente volta a rodar', async () => {
  await receberTexto(db, relogio, 'primeira');
  const conversa = await conversaDoLead(pool);
  await pool.query(`UPDATE "Turns" SET status = 'ok'`);
  await inserirMensagensAntigas(conversa.id, 29, new Date(T0.getTime() + 60_000));
  relogio.avancar(30 * 60_000);
  assert.equal((await turnoCom('31ª')).decisao.acao, 'pular');

  relogio.avancar(61 * 60_000);
  assert.equal((await turnoCom('voltei')).decisao.acao, 'agente');
});

test('texto acima de 2.000 caracteres é cortado no histórico que vai ao modelo', async () => {
  const longo = 'a'.repeat(2500);
  await receberTexto(db, relogio, longo);
  const conversa = await conversaDoLead(pool);
  const [gravada] = await mensagensDa(pool, conversa.id, 'entrada');
  assert.equal(gravada.texto.length, 2500, 'a mensagem é gravada inteira');
  const [noHistorico] = await obterHistoricoConversa(db, conversa.id);
  assert.equal(noHistorico!.texto!.length, 2000);
});

// ---------- Opt-out com confirmação (B7) ----------

test('a palavra-chave só envia a pergunta de confirmação, sem encerrar a conversa', async () => {
  const { conversaId, decisao } = await turnoCom('Parar');
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'opt_out' });
  const c = await conversaDoLead(pool);
  assert.equal(c.status, 'ativa');
  assert.equal(c.dataOptOut, null);
  assert.equal(c.dataPedidoOptOut.getTime(), relogio.agora().getTime());
  const avisos = await avisosSistema(conversaId);
  assert.deepEqual(
    avisos.map((m) => m.texto),
    [TEXTOS_FIXOS.confirmacaoOptOut],
  );
});

for (const confirmacao of ['sim', 'Sim!', 'parar']) {
  test(`"${confirmacao}" confirma: o DOMAIN encerra, preenche dataOptOut e envia a mensagem final`, async () => {
    await turnoCom('sair');
    relogio.avancar(60_000);
    const { conversaId, decisao } = await turnoCom(confirmacao);
    assert.deepEqual(decisao, { acao: 'pular', motivo: 'opt_out' });
    const c = await conversaDoLead(pool);
    assert.equal(c.status, 'encerrada');
    assert.equal(c.dataOptOut.getTime(), relogio.agora().getTime());
    assert.equal(c.motivoParada, 'opt_out');
    assert.equal(c.dataPedidoOptOut, null);
    assert.deepEqual(
      (await avisosSistema(conversaId)).map((m) => m.texto),
      [TEXTOS_FIXOS.confirmacaoOptOut, TEXTOS_FIXOS.optOutAplicado],
    );
  });
}

test('qualquer outra resposta cancela o pedido e segue o fluxo normal', async () => {
  await turnoCom('cancelar inscrição');
  relogio.avancar(60_000);
  const { decisao } = await turnoCom('não, foi engano. Quero ver o decorado');
  assert.equal(decisao.acao, 'agente');
  const c = await conversaDoLead(pool);
  assert.equal(c.dataPedidoOptOut, null);
  assert.equal(c.dataOptOut, null);
  assert.equal(c.status, 'ativa');
});

test('palavra-chave no meio de uma frase não é opt-out: o agente decide', async () => {
  const { decisao } = await turnoCom('quero sair do aluguel, por isso estou procurando');
  assert.equal(decisao.acao, 'agente');
  assert.equal((await conversaDoLead(pool)).dataPedidoOptOut, null);
});

// ---------- Agente pausado (A51) ----------

const pausado = { agentePausado: true };

test('com o agente pausado, a conversa ativa passa para a equipe e a mensagem fica no CHAT', async () => {
  const { turno, conversaId, decisao } = await turnoCom('oi, quero saber do apartamento', pausado);
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'agente_pausado' });
  const c = await conversaDoLead(pool);
  assert.equal(c.status, 'com_humano', 'a conversa vai para o topo da aba Conversas, aguardando resposta');
  assert.equal(c.dataPrimeiraPassagem.getTime(), relogio.agora().getTime());
  assert.equal(c.dataEnvioTriagem, null);
  assert.equal(c.etapaPortao, 'aberto', 'quem a equipe atendeu não volta às perguntas do portão (A46)');
  const turn = (await turnsDa(pool, conversaId)).find((t) => t.id === turno.turnId);
  assert.equal(turn.status, 'ok');
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0, 'nada sai para o lead');
  assert.equal((await mensagensDa(pool, conversaId, 'entrada')).length, 1);
  const { rows: eventos } = await pool.query(
    `SELECT tipo, ator, dados FROM "Eventos" WHERE "entidadeId" = $1 AND tipo = 'conversa_assumida'`,
    [conversaId],
  );
  assert.deepEqual(eventos, [{ tipo: 'conversa_assumida', ator: 'sistema', dados: { motivo: 'agente_pausado' } }]);
});

test('com o agente pausado, a conversa encerrada também passa para a equipe quando o lead volta', async () => {
  await receberTexto(db, relogio, 'oi');
  const conversa = await conversaDoLead(pool);
  await pool.query(`UPDATE "Conversas" SET status = 'encerrada' WHERE id = $1`, [conversa.id]);
  await pool.query(`UPDATE "Turns" SET status = 'ok'`);
  relogio.avancar(60_000);
  const { decisao } = await turnoCom('voltei', pausado);
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'agente_pausado' });
  assert.equal((await conversaDoLead(pool)).status, 'com_humano');
});

test('com o agente pausado, o opt-out por palavra-chave continua valendo', async () => {
  const { conversaId, decisao } = await turnoCom('Parar', pausado);
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'opt_out' });
  assert.deepEqual(
    (await avisosSistema(conversaId)).map((m) => m.texto),
    [TEXTOS_FIXOS.confirmacaoOptOut],
  );
});

test('sem a chave, o agente volta a ser chamado nas conversas que continuam ativas', async () => {
  const { decisao } = await turnoCom('oi', { agentePausado: false });
  assert.equal(decisao.acao, 'agente');
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

// ---------- Conversa sem modelo de atendimento ----------
test('conversa sem produto, ou de produto sem modelo, passa para a equipe quando o lead escreve', async () => {
  const { conversaId, decisao } = await turnoCom('oi, vi o site de vocês', { semModelo: true });
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'sem_modelo' });
  const conversa = await conversaDoLead(pool);
  assert.equal(conversa.status, 'com_humano');
  assert.deepEqual(conversa.dataPrimeiraPassagem, relogio.agora());
  const evento = await pool.query(
    `SELECT dados FROM "Eventos" WHERE tipo = 'conversa_assumida' AND "entidadeId" = $1`,
    [conversaId],
  );
  assert.deepEqual(evento.rows[0].dados, { motivo: 'sem_modelo_de_atendimento' });
  // O sistema não deduz o produto: a conversa continua sem ele.
  assert.equal(conversa.produtoAtivoId, null);
  assert.deepEqual(await avisosSistema(conversaId), []);
});

test('no produto com modelo de atendimento, o turno segue para o agente', async () => {
  const { decisao } = await turnoCom('oi');
  assert.equal(decisao.acao, 'agente');
});
