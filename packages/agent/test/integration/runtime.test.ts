import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../domain/test/integration/banco.ts';
import {
  criarCanal,
  receberTexto,
  conversaDoLead,
  turnsDa,
  mensagensDa,
} from '../../../domain/test/integration/conversa.ts';
import { criarDb, relogioFixo, pegarTurnPendente, type TurnoEmCurso } from '@thrust/domain';
import { rodarAgente, modeloRoteirizado, INSTRUCOES, type Modelo } from '../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const USO = { tokensEntrada: 1000, tokensSaida: 200, tokensCacheLido: 800, tokensCacheGravado: 150 };
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let turno: TurnoEmCurso;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  await criarCanal(pool);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi, quero saber do apartamento');
  conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

test('responder grava a mensagem pendente, e os ids informados pelo modelo são ignorados', async () => {
  const outroId = crypto.randomUUID();
  const modelo = modeloRoteirizado(
    [
      [{ nome: 'responder', argumentos: { texto: 'Oi! Que bom que escreveu.', conversaId: outroId, turnId: outroId } }],
      [], // com o retorno da tool, o modelo termina sem chamar mais nada
    ],
    { nome: 'modelo-falso', uso: USO },
  );
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'ok');

  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(saida.length, 1);
  assert.equal(saida[0].texto, 'Oi! Que bom que escreveu.');
  assert.equal(saida[0].status, 'pendente');
  assert.equal(saida[0].turnId, turno.turnId);
  assert.equal((await pool.query(`SELECT 1 FROM "Mensagens" WHERE "conversaId" = $1`, [outroId])).rowCount, 0);
});

test('o modelo não vê os ids no schema da tool, e recebe o histórico e o retorno da tool', async () => {
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Oi!' } }], []], {
    nome: 'modelo-falso',
    uso: USO,
  });
  await rodarAgente({ db, modelo, relogio }, turno);

  const [primeiro, segundo] = modelo.pedidos;
  const responderTool = primeiro!.tools.find((t) => t.nome === 'responder');
  assert.ok(responderTool, 'responder está entre as tools');
  assert.deepEqual(Object.keys(responderTool.parametros.properties).sort(), ['categoria', 'conversaReal', 'texto']);
  assert.deepEqual(
    responderTool.parametros.required,
    ['texto', 'conversaReal'],
    'o modelo sempre diz se a conversa é real',
  );
  assert.ok(primeiro!.instrucoes.length > 0);
  assert.match(JSON.stringify(primeiro!.entrada), /oi, quero saber do apartamento/);
  const retorno = segundo!.entrada.find((i) => i.tipo === 'resultado');
  assert.ok(
    retorno?.tipo === 'resultado' && JSON.parse(retorno.saida).ok === true,
    'o retorno da tool volta ao modelo',
  );
});

test('o que o modelo diz em conversaReal marca a conversa (A45)', async () => {
  const marca = async () =>
    (await pool.query(`SELECT "conversaReal" FROM "Conversas" WHERE id = $1`, [conversaId])).rows[0].conversaReal;
  assert.equal(await marca(), false);
  const modelo = modeloRoteirizado(
    [[{ nome: 'responder', argumentos: { texto: 'Legal! Seria para morar?', conversaReal: true } }], []],
    { uso: USO },
  );
  await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(await marca(), true);
});

test('a entrada vem na ordem do cache: instruções fixas, histórico e contexto do turno', async () => {
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Oi!' } }], []], { uso: USO });
  await rodarAgente({ db, modelo, relogio }, turno);

  const [primeiro, segundo] = modelo.pedidos;
  assert.equal(primeiro!.instrucoes, INSTRUCOES, 'as instruções não levam o contexto do turno');
  const ultimo = primeiro!.entrada.at(-1)!;
  assert.ok(ultimo.tipo === 'mensagem' && ultimo.papel === 'developer', 'o contexto fecha a entrada');
  assert.match(ultimo.texto, /^# Contexto do turno/);
  const historico = primeiro!.entrada.slice(0, -1);
  assert.ok(historico.length > 0);
  assert.ok(historico.every((i) => i.tipo === 'mensagem' && i.papel !== 'developer'));
  // Na ida seguinte do mesmo turno, o prefixo é o mesmo, e as tools vêm depois do contexto.
  assert.deepEqual(segundo!.entrada.slice(0, primeiro!.entrada.length), primeiro!.entrada);
  assert.deepEqual(
    segundo!.entrada.slice(primeiro!.entrada.length).map((i) => i.tipo),
    ['chamada', 'resultado'],
  );
});

test('no turno seguinte, o modelo recebe as consultas ao produto dos turnos anteriores (A28)', async () => {
  const primeiro = modeloRoteirizado(
    [
      [{ nome: 'consultarProduto', argumentos: { tema: 'condominio' } }],
      [{ nome: 'responder', argumentos: { texto: 'O condomínio fica em cerca de R$ 320.' } }],
      [],
    ],
    { uso: USO },
  );
  await rodarAgente({ db, modelo: primeiro, relogio }, turno);
  const { rows: gravadas } = await pool.query(
    `SELECT "callId", result FROM "ToolCalls" WHERE "turnId" = $1 AND tool = 'consultarProduto'`,
    [turno.turnId],
  );
  assert.equal(gravadas.length, 1);

  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'e tem vaga?');
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  const segundo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Tem.' } }], []], { uso: USO });
  await rodarAgente({ db, modelo: segundo, relogio }, { turnId: pego.id, workerId: 'A' });

  const entrada = segundo.pedidos[0]!.entrada;
  assert.deepEqual(
    entrada.map((i) => (i.tipo === 'mensagem' ? i.papel : i.tipo)),
    ['user', 'chamada', 'resultado', 'assistant', 'user', 'developer'],
    'a consulta fica entre a pergunta do lead e a resposta, e o contexto continua fechando a entrada',
  );
  const chamada = entrada[1]!;
  const resultado = entrada[2]!;
  assert.ok(chamada.tipo === 'chamada' && resultado.tipo === 'resultado');
  assert.equal(chamada.nome, 'consultarProduto');
  assert.equal(chamada.callId, gravadas[0].callId);
  assert.deepEqual(JSON.parse(chamada.argumentos), { tema: 'condominio' });
  assert.equal(resultado.callId, gravadas[0].callId);
  assert.deepEqual(JSON.parse(resultado.saida), gravadas[0].result);
  // responder não volta: o que ele fez já é a mensagem do agente no histórico.
  assert.equal(entrada.filter((i) => i.tipo === 'chamada').length, 1);
});

test('grava ToolCalls, e tokens, modelo e versão do prompt em Turns', async () => {
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Oi!' } }], []], {
    nome: 'modelo-falso',
    uso: USO,
  });
  await rodarAgente({ db, modelo, relogio }, turno);

  const { rows: chamadas } = await pool.query(`SELECT * FROM "ToolCalls" WHERE "turnId" = $1`, [turno.turnId]);
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].tool, 'responder');
  assert.ok(chamadas[0].callId);
  assert.deepEqual(chamadas[0].args, { texto: 'Oi!' });
  assert.equal(chamadas[0].result.ok, true);

  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'ok');
  assert.equal(turn.tokensEntrada, 2 * 1000);
  assert.equal(turn.tokensSaida, 2 * 200);
  assert.equal(turn.tokensCacheLido, 2 * 800);
  assert.equal(turn.tokensCacheGravado, 2 * 150);
  assert.equal(turn.modelo, 'modelo-falso');
  assert.ok(turn.promptVersion);
});

test('texto do modelo fora de responder fica registrado em Eventos, e o lead não recebe nada (A27)', async () => {
  const modelo = modeloRoteirizado([{ texto: 'Oi! Como posso te chamar?', chamadas: [] }], { uso: USO });
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'ok');
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
  const { rows } = await pool.query(`SELECT * FROM "Eventos" WHERE tipo = 'turno.texto_fora_de_tool'`);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].entidade, 'Turns');
  assert.equal(rows[0].entidadeId, turno.turnId);
  assert.equal(rows[0].ator, 'agente');
  assert.deepEqual(rows[0].dados, { texto: 'Oi! Como posso te chamar?' });
});

test('texto sem responder volta ao modelo uma vez, avisando que o lead não recebeu, e a resposta sai (A27)', async () => {
  const modelo = modeloRoteirizado(
    [
      { texto: 'Oi! Como posso te chamar?', chamadas: [] },
      [{ nome: 'responder', argumentos: { texto: 'Oi! Como posso te chamar?' } }],
      [],
    ],
    { uso: USO },
  );
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'ok');
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => m.texto),
    ['Oi! Como posso te chamar?'],
  );
  const segunda = modelo.pedidos[1]!.entrada;
  const [texto, aviso] = segunda.slice(-2);
  assert.ok(texto?.tipo === 'mensagem' && texto.papel === 'assistant' && texto.texto === 'Oi! Como posso te chamar?');
  assert.ok(aviso?.tipo === 'mensagem' && aviso.papel === 'developer' && /não foi enviado/.test(aviso.texto));
});

test('o runtime insiste uma vez só: texto de novo sem responder termina em silêncio (A27)', async () => {
  const modelo = modeloRoteirizado(
    [
      { texto: 'Oi!', chamadas: [] },
      { texto: 'Oi de novo!', chamadas: [] },
    ],
    { uso: USO },
  );
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'ok');
  assert.equal(modelo.pedidos.length, 2);
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
});

test('depois de responder, texto solto não volta ao modelo (A27)', async () => {
  const modelo = modeloRoteirizado(
    [[{ nome: 'responder', argumentos: { texto: 'Oi!' } }], { texto: 'Pronto, mensagem enviada.', chamadas: [] }],
    { uso: USO },
  );
  await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(modelo.pedidos.length, 2);
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 1);
});

test('turno sem responder é silêncio: termina ok, sem mensagem', async () => {
  const modelo = modeloRoteirizado([[]], { nome: 'modelo-falso', uso: USO });
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'ok');
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
  assert.equal((await turnsDa(pool, conversaId))[0].status, 'ok');
});

test('turno perdido termina sem erro e sem gravar resposta, mas os tokens gastos ficam no Turn', async () => {
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'Oi!' } }], []], {
    nome: 'modelo-falso',
    uso: USO,
  });
  // Outro worker toma o turno enquanto o modelo responde.
  const tomado: Modelo = {
    nome: modelo.nome,
    async gerar(pedido, opcoes) {
      await pool.query(`UPDATE "Turns" SET "lockedBy" = 'B' WHERE id = $1`, [turno.turnId]);
      return modelo.gerar(pedido, opcoes);
    },
  };
  const r = await rodarAgente({ db, modelo: tomado, relogio }, turno);
  assert.equal(r.status, 'perdido');
  assert.equal(modelo.pedidos.length, 1, 'o agente para no primeiro erro de dono');
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.lockedBy, 'B', 'o novo dono continua dono');
  assert.equal(turn.status, 'rodando');
  // A chamada ao modelo já foi paga: os tokens são somados ao Turn, sem apagar os do novo dono.
  assert.deepEqual(
    [turn.tokensEntrada, turn.tokensSaida, turn.tokensCacheLido, turn.tokensCacheGravado],
    [1000, 200, 800, 150],
  );
});

test('mensagem nova no meio do turno: o agente para e o turno fica substituido', async () => {
  relogio.avancar(2000);
  await receberTexto(db, relogio, 'esqueci: tem varanda?');
  const modelo = modeloRoteirizado([[{ nome: 'responder', argumentos: { texto: 'resposta velha' } }], []], {
    nome: 'modelo-falso',
    uso: USO,
  });
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'substituido');
  assert.equal(modelo.pedidos.length, 1);
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
  const turns = await turnsDa(pool, conversaId);
  assert.deepEqual(
    turns.map((t) => t.status),
    ['substituido', 'pendente'],
  );
  assert.deepEqual(
    [turns[0].tokensEntrada, turns[0].tokensSaida, turns[0].tokensCacheLido, turns[0].tokensCacheGravado],
    [1000, 200, 800, 150],
    'a resposta descartada também custou',
  );
  assert.equal(turns[0].modelo, 'modelo-falso');
  assert.ok(turns[0].promptVersion);
});

test('os tokens de cada ida ao modelo ficam gravados mesmo se o turno não chega ao fim', async () => {
  // A segunda ida ao modelo é cancelada (prazo ou deploy): a primeira já foi paga.
  const cancelar = new AbortController();
  const roteiro = modeloRoteirizado([[{ nome: 'parametro_qualquer', argumentos: {} }]], {
    nome: 'modelo-falso',
    uso: USO,
  });
  const modelo = {
    ...roteiro,
    async gerar(...args: Parameters<typeof roteiro.gerar>) {
      if (roteiro.pedidos.length === 1) {
        cancelar.abort(new Error('prazo do turno'));
        throw cancelar.signal.reason;
      }
      return roteiro.gerar(...args);
    },
  };
  await assert.rejects(rodarAgente({ db, modelo, relogio }, turno, { signal: cancelar.signal }));
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.status, 'rodando', 'quem chamou decide o fim do turno');
  assert.deepEqual(
    [turn.tokensEntrada, turn.tokensSaida, turn.tokensCacheLido, turn.tokensCacheGravado],
    [1000, 200, 800, 150],
  );
});

test('depois de responder, consultar o produto é recusado: a consulta vem antes da resposta', async () => {
  const modelo = modeloRoteirizado(
    [
      [{ nome: 'responder', argumentos: { texto: 'O studio tem 24 m².' } }],
      [{ nome: 'consultarProduto', argumentos: { tema: 'tipologias' } }],
      [{ nome: 'buscarProdutos', argumentos: {} }],
      [],
    ],
    { nome: 'modelo-falso', uso: USO },
  );
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'ok');
  const { rows } = await pool.query(
    `SELECT tool, result FROM "ToolCalls" WHERE "turnId" = $1 ORDER BY "createdAt", id`,
    [turno.turnId],
  );
  assert.deepEqual(
    rows.map((x) => [x.tool, x.result.ok]),
    [
      ['responder', true],
      ['consultarProduto', false],
      ['buscarProdutos', false],
    ],
  );
  assert.equal(rows[1].result.codigo, 'fora_de_ordem');
  assert.match(rows[1].result.orientacao, /antes de responder/);
  assert.match(rows[1].result.orientacao, /não envie outra mensagem/i);
});

test('consulta e resposta na mesma ida ao modelo: a consulta roda e a resposta é recusada, para ser escrita depois', async () => {
  const modelo = modeloRoteirizado(
    [
      [
        { nome: 'responder', argumentos: { texto: 'O studio tem 24 m².' } },
        { nome: 'consultarProduto', argumentos: { tema: 'tipologias' } },
      ],
      [{ nome: 'responder', argumentos: { texto: 'O studio tem 24 ou 30 m².' } }],
      [],
    ],
    { nome: 'modelo-falso', uso: USO },
  );
  await rodarAgente({ db, modelo, relogio }, turno);
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => m.texto),
    ['O studio tem 24 ou 30 m².'],
    'só a resposta escrita depois da consulta chega ao lead',
  );
  const { rows } = await pool.query(
    `SELECT tool, result FROM "ToolCalls" WHERE "turnId" = $1 ORDER BY "createdAt", id`,
    [turno.turnId],
  );
  const recusada = rows.find((x) => x.tool === 'responder' && x.result.ok === false);
  assert.equal(recusada.result.codigo, 'fora_de_ordem');
});

const AVISO = 'Vou chamar alguém da equipe para continuar com você por aqui. Só aguardar um pouco.';
const passagem = { nome: 'transferirParaHumano', argumentos: { motivo: 'reclamacao', mensagem: AVISO } };

test('depois da passagem para a equipe, responder é recusado: o lead recebe um aviso só (A39)', async () => {
  const modelo = modeloRoteirizado(
    [[passagem], [{ nome: 'responder', argumentos: { texto: 'Um atendente já vai falar com você.' } }], []],
    { nome: 'modelo-falso', uso: USO },
  );
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'ok');
  assert.deepEqual(
    (await mensagensDa(pool, conversaId, 'saida')).map((m) => m.texto),
    [AVISO],
  );
  const { rows } = await pool.query(
    `SELECT tool, result FROM "ToolCalls" WHERE "turnId" = $1 ORDER BY "createdAt", id`,
    [turno.turnId],
  );
  assert.deepEqual(
    rows.map((x) => [x.tool, x.result.ok]),
    [
      ['transferirParaHumano', true],
      ['responder', false],
    ],
  );
  assert.equal(rows[1].result.codigo, 'fora_de_ordem');
  assert.match(rows[1].result.orientacao, /já recebeu/);
});

test('passagem e responder na mesma ida ao modelo: só o aviso da passagem chega ao lead (A39)', async () => {
  const modelo = modeloRoteirizado(
    [[passagem, { nome: 'responder', argumentos: { texto: 'Um atendente já vai falar com você.' } }], []],
    { nome: 'modelo-falso', uso: USO },
  );
  await rodarAgente({ db, modelo, relogio }, turno);
  assert.deepEqual(
    (await mensagensDa(pool, conversaId, 'saida')).map((m) => m.texto),
    [AVISO],
  );
});

test('o aviso da passagem conta como resposta do turno: texto solto depois dele não volta ao modelo (A39)', async () => {
  const modelo = modeloRoteirizado([[passagem], { texto: 'Pronto, passei para a equipe.', chamadas: [] }], {
    uso: USO,
  });
  const r = await rodarAgente({ db, modelo, relogio }, turno);
  assert.equal(r.status, 'ok');
  assert.equal(modelo.pedidos.length, 2);
});
