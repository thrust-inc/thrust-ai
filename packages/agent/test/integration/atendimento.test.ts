// Conversa conduzida por um modelo de atendimento: o produto aponta para a definição de teste, e o
// agente roteirizado segue o que o motor libera. O que se confere é o que o modelo recebe, o que
// fica gravado e o que o lead recebe.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../domain/test/integration/banco.ts';
import {
  criarCanal,
  receberTexto,
  conversaDoLead,
  mensagensDa,
  turnsDa,
} from '../../../domain/test/integration/conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  lerModelosDeAtendimento,
  lerRespostas,
  CTX_AGENTE,
  type TurnoEmCurso,
} from '@thrust/domain';
import { TOOLS } from '../../src/tools.ts';
import {
  rodarAgente,
  modeloRoteirizado,
  instrucoesDoAtendimento,
  definicoesDasTools,
  versaoDoAtendimento,
  type PassoRoteiro,
} from '../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const modelos = lerModelosDeAtendimento(new URL('../../../domain/test/unit/atendimento/modelos/', import.meta.url));
const TESTE = modelos.get('teste')!;
let relogio: ReturnType<typeof relogioFixo>;
let conversaId: string;
let produtoId: string;
let turno: TurnoEmCurso;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  produtoId = (await criarCanal(pool)).produtoId;
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $1`, [produtoId]);
  relogio = relogioFixo(T0);
  await receberTexto(db, relogio, 'oi, quero saber do apartamento');
  conversaId = (await conversaDoLead(pool)).id;
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, produtoId]);
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function rodar(roteiro: PassoRoteiro[]) {
  const modelo = modeloRoteirizado(roteiro);
  const fim = await rodarAgente({ db, modelo, relogio, modelos }, turno);
  const chamadas = await pool.query(
    `SELECT tool, result FROM "ToolCalls" WHERE "turnId" = $1 ORDER BY "createdAt", id`,
    [turno.turnId],
  );
  return { fim, modelo, chamadas: chamadas.rows as { tool: string; result: Record<string, unknown> }[] };
}
const saidas = async () => (await mensagensDa(pool, conversaId, 'saida')).map((m) => m.texto);
const nomes = (tools: { nome: string }[]) => tools.map((t) => t.nome);
const contextoDe = (pedido: { entrada: { tipo: string; texto?: string }[] }) => {
  const item = pedido.entrada.find((i) => i.tipo === 'mensagem' && i.texto?.startsWith('# Contexto do turno'));
  return JSON.parse(item!.texto!.replace('# Contexto do turno\n\n', ''));
};

test('o produto com modelo recebe o núcleo do atendimento, a definição e o objetivo da vez, sem portão', async () => {
  const { fim, modelo } = await rodar([
    [{ nome: 'responder', argumentos: { texto: 'Oi! Como posso te chamar?' } }],
    [],
  ]);
  assert.equal(fim.status, 'ok');
  const [pedido] = modelo.pedidos;
  assert.equal(pedido!.instrucoes, instrucoesDoAtendimento(TESTE));
  assert.match(pedido!.instrucoes, /# Modelo de atendimento: Modelo de teste/);
  assert.match(pedido!.instrucoes, /Você se apresenta como Laura\./);
  const contexto = contextoDe(pedido!);
  assert.equal(contexto.atendimento.objetivoDaVez.chave, 'nome');
  assert.ok(!('personas' in contexto) && !('triagem' in contexto));
  assert.deepEqual(nomes(pedido!.tools), ['responder', 'registrarResposta', 'transferirParaHumano']);
  // O lead recebe a resposta do agente, e não a pergunta do portão.
  assert.deepEqual(await saidas(), ['Oi! Como posso te chamar?']);
});

test('as ferramentas da conversa conduzida não pedem conversaReal e trazem os motivos da definição', async () => {
  const { modelo } = await rodar([[]]);
  const tools = modelo.pedidos[0]!.tools;
  const responder = tools.find((t) => t.nome === 'responder')!;
  assert.deepEqual(Object.keys(responder.parametros.properties), ['texto', 'opcoesDe']);
  assert.deepEqual(responder.parametros.required, ['texto']);
  const transferir = tools.find((t) => t.nome === 'transferirParaHumano')!;
  // Só os motivos que o agente decide: os outros, o sistema dispara por resposta ou conclusão.
  assert.deepEqual(transferir.parametros.properties.motivo!.enum, ['pediu_pessoa', 'remarcar_visita']);
  const consultar = definicoesDasTools(['consultarProduto'], TESTE)[0]!;
  assert.deepEqual(Object.keys(consultar.parametros.properties), ['tema']);
  const registrar = tools.find((t) => t.nome === 'registrarResposta')!;
  assert.deepEqual(registrar.parametros.required, ['objetivo', 'valor']);
});

test('o registro grava a resposta, devolve o próximo objetivo e libera a ferramenta que a trava segurava', async () => {
  const { modelo, chamadas } = await rodar([
    [{ nome: 'registrarResposta', argumentos: { objetivo: 'nome', valor: 'Marina' } }],
    [{ nome: 'responder', argumentos: { texto: 'Prazer, Marina! Hoje você mora de aluguel ou com a família?' } }],
    [],
  ]);
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), conversaId), { nome: 'Marina' });
  const registro = chamadas.find((c) => c.tool === 'registrarResposta')!.result as {
    ok: boolean;
    atendimento: { objetivoDaVez: { chave: string } };
  };
  assert.equal(registro.ok, true);
  assert.equal(registro.atendimento.objetivoDaVez.chave, 'moradia');
  // consultarProduto só depois do nome: aparece na ida seguinte ao registro.
  assert.ok(!nomes(modelo.pedidos[0]!.tools).includes('consultarProduto'));
  assert.ok(nomes(modelo.pedidos[1]!.tools).includes('consultarProduto'));
  assert.deepEqual(await saidas(), ['Prazer, Marina! Hoje você mora de aluguel ou com a família?']);
});

test('a resposta escrita na mesma ida do registro não sai: o agente lê o próximo objetivo antes', async () => {
  const { chamadas } = await rodar([
    [
      { nome: 'registrarResposta', argumentos: { objetivo: 'nome', valor: 'Marina' } },
      { nome: 'responder', argumentos: { texto: 'Prazer! Qual a sua renda?' } },
    ],
    [{ nome: 'responder', argumentos: { texto: 'Prazer, Marina! Onde você mora hoje?' } }],
    [],
  ]);
  const recusada = chamadas.find((c) => c.tool === 'responder')!.result;
  assert.equal(recusada.codigo, 'fora_de_ordem');
  assert.deepEqual(await saidas(), ['Prazer, Marina! Onde você mora hoje?']);
});

test('a mensagem fora das regras do modelo é recusada e volta ao agente para reescrever', async () => {
  const { chamadas } = await rodar([
    [{ nome: 'responder', argumentos: { texto: 'Sua visita está marcada!' } }],
    [{ nome: 'responder', argumentos: { texto: 'Você já está aprovado!' } }],
    [{ nome: 'responder', argumentos: { texto: 'Oi! Como posso te chamar? 😊' } }],
    [],
  ]);
  assert.deepEqual(
    chamadas.map((c) => c.result.codigo ?? 'ok'),
    ['fora_do_modelo', 'fora_do_modelo', 'ok'],
  );
  assert.deepEqual(await saidas(), ['Oi! Como posso te chamar? 😊']);
});

test('a resposta que leva ao especialista deixa só a passagem, e a conversa vai para a equipe com o motivo dela', async () => {
  const { modelo, chamadas } = await rodar([
    [{ nome: 'registrarResposta', argumentos: { objetivo: 'moradia', valor: 'propria' } }],
    [
      {
        nome: 'transferirParaHumano',
        argumentos: {
          motivo: 'pediu_pessoa',
          mensagem: 'Vou te transferir para um especialista aqui mesmo na conversa.',
        },
      },
    ],
    [],
  ]);
  assert.deepEqual(nomes(modelo.pedidos[1]!.tools), ['transferirParaHumano']);
  // Com a passagem devida, o motivo dela entra nas opções da ferramenta.
  const motivos = modelo.pedidos[1]!.tools[0]!.parametros.properties.motivo!.enum;
  assert.deepEqual(motivos, ['pediu_pessoa', 'remarcar_visita', 'imovel_proprio']);
  assert.equal(chamadas.at(-1)!.result.ok, true);
  assert.equal((await conversaDoLead(pool)).status, 'com_humano');
  const aviso = (await pool.query(`SELECT payload FROM "Notificacoes"`)).rows[0];
  assert.deepEqual(aviso.payload, { motivo: 'imovel_proprio' });
  assert.deepEqual(await saidas(), ['Vou te transferir para um especialista aqui mesmo na conversa.']);
});

test('o lead que pede uma pessoa é passado na hora, sem estar qualificado', async () => {
  const { chamadas } = await rodar([
    [{ nome: 'transferirParaHumano', argumentos: { motivo: 'pediu_pessoa', mensagem: 'Claro! Já te transfiro.' } }],
    [],
  ]);
  assert.equal(chamadas[0]!.result.ok, true);
  assert.equal((await conversaDoLead(pool)).status, 'com_humano');
});

test('o aviso da passagem também passa pelos validadores do modelo', async () => {
  const { chamadas } = await rodar([
    [{ nome: 'transferirParaHumano', argumentos: { motivo: 'pediu_pessoa', mensagem: 'Sua visita está marcada!' } }],
    [],
  ]);
  assert.equal(chamadas[0]!.result.codigo, 'fora_do_modelo');
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

test('ferramenta que a definição não lista não existe na conversa conduzida', async () => {
  const { chamadas } = await rodar([[{ nome: 'marcarQualificado', argumentos: { interesse: 'real' } }], []]);
  assert.equal(chamadas[0]!.result.codigo, 'parametro_invalido');
});

test('o turno grava a versão do núcleo junto com a da definição', async () => {
  await rodar([[{ nome: 'responder', argumentos: { texto: 'Oi! Como posso te chamar?' } }], []]);
  const [turn] = await turnsDa(pool, conversaId);
  assert.equal(turn.promptVersion, versaoDoAtendimento(TESTE));
  assert.match(turn.promptVersion, /^nucleo@[0-9a-f]{7}\+teste@[0-9a-f]{7}$/);
});

test('o agente não usa um motivo que só o sistema dispara: confirmar horário sem os objetivos respondidos é recusado', async () => {
  const { chamadas } = await rodar([
    [{ nome: 'transferirParaHumano', argumentos: { motivo: 'confirmar_horario', mensagem: 'Já te transfiro.' } }],
    [],
  ]);
  assert.equal(chamadas[0]!.result.codigo, 'parametro_invalido');
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

test('depois que a equipe devolve a conversa, a passagem que já aconteceu não se repete, e o agente volta a responder', async () => {
  await rodar([
    [{ nome: 'registrarResposta', argumentos: { objetivo: 'moradia', valor: 'propria' } }],
    [{ nome: 'transferirParaHumano', argumentos: { motivo: 'imovel_proprio', mensagem: 'Já te transfiro.' } }],
    [],
  ]);
  assert.equal((await conversaDoLead(pool)).status, 'com_humano');
  // A equipe devolve, e o lead escreve de novo.
  await pool.query(`UPDATE "Conversas" SET status = 'ativa' WHERE id = $1`, [conversaId]);
  relogio.avancar(60_000);
  await receberTexto(db, relogio, 'oi, voltei');
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  turno = { turnId: pego.id, workerId: 'A' };
  const { modelo } = await rodar([[{ nome: 'responder', argumentos: { texto: 'Oi! Como posso te chamar?' } }], []]);
  const [pedido] = modelo.pedidos;
  assert.ok(nomes(pedido!.tools).includes('responder'));
  assert.equal(contextoDe(pedido!).atendimento.passagem, null);
  assert.equal(contextoDe(pedido!).atendimento.objetivoDaVez.chave, 'nome');
  assert.equal((await saidas()).at(-1), 'Oi! Como posso te chamar?');
  assert.equal((await conversaDoLead(pool)).status, 'ativa');
});

// Botões e listas: as opções do objetivo saem com a mensagem, e o toque do lead vira resposta.
test('responder com as opções de um objetivo grava a mensagem com os botões dele', async () => {
  const { chamadas } = await rodar([
    [{ nome: 'registrarResposta', argumentos: { objetivo: 'nome', valor: 'Marina' } }],
    [{ nome: 'responder', argumentos: { texto: 'Prazer, Marina! Onde você mora hoje?', opcoesDe: 'moradia' } }],
    [],
  ]);
  assert.equal(chamadas.at(-1)!.result.ok, true);
  const [mensagem] = await mensagensDa(pool, conversaId, 'saida');
  assert.equal(mensagem.opcoes.formato, 'botoes');
  assert.deepEqual(
    mensagem.opcoes.itens.map((i: { id: string }) => i.id),
    ['moradia:aluguel', 'moradia:familia', 'moradia:propria'],
  );
});

test('as opções só valem para objetivo pendente que as tem: fora disso, a mensagem não sai', async () => {
  const { chamadas } = await rodar([
    [{ nome: 'responder', argumentos: { texto: 'Como posso te chamar?', opcoesDe: 'nome' } }],
    [{ nome: 'responder', argumentos: { texto: 'Como posso te chamar?', opcoesDe: 'fgts' } }],
    [{ nome: 'responder', argumentos: { texto: 'Como posso te chamar?' } }],
    [],
  ]);
  assert.deepEqual(
    chamadas.map((c) => c.result.codigo ?? 'ok'),
    ['parametro_invalido', 'parametro_invalido', 'ok'],
  );
  assert.deepEqual(await saidas(), ['Como posso te chamar?']);
});

test('o toque do lead numa opção é registrado antes de o agente rodar: o contexto já traz a resposta', async () => {
  await pool.query(`UPDATE "Mensagens" SET "opcaoId" = 'moradia:aluguel' WHERE "turnId" = $1`, [turno.turnId]);
  const { modelo } = await rodar([
    [{ nome: 'responder', argumentos: { texto: 'Legal! E como posso te chamar?' } }],
    [],
  ]);
  assert.deepEqual(await lerRespostas(db.cliente(CTX_AGENTE), conversaId), { moradia: 'aluguel' });
  const contexto = contextoDe(modelo.pedidos[0]!);
  assert.deepEqual(contexto.atendimento.respondidos, [{ chave: 'moradia', resposta: 'Moro de aluguel' }]);
  assert.equal(contexto.atendimento.objetivoDaVez.chave, 'nome');
});

test('o item do catálogo que depende da renda sai na consulta depois que o lead responde o objetivo da renda', async () => {
  await pool.query(
    `INSERT INTO "NotasProduto" (id, "produtoId", tipo, tema, titulo, texto, exposicao, "updatedAt")
     VALUES (gen_random_uuid(), $1, 'fato', 'unidades', 'unidades', 'Há unidades para cada faixa de renda.', 'com_renda', now())`,
    [produtoId],
  );
  // O objetivo da renda é o que pega as opções das faixas do produto, como no MCMV.
  const atendimento = structuredClone(TESTE);
  atendimento.definicao.objetivos.find((o) => o.chave === 'renda')!.opcoesDoProduto = {
    fonte: 'faixasRenda',
    passagem: null,
  };
  const { leadId } = await conversaDoLead(pool);
  const consultar = () =>
    TOOLS.find((t) => t.nome === 'consultarProduto')!.executar(
      { tema: 'unidades' },
      { db, relogio, turno, conversaId, leadId, produtoAtivoId: produtoId, atendimento },
    ) as Promise<{ itens: unknown[]; falta?: string[] }>;

  const antes = await consultar();
  assert.deepEqual([antes.itens.length, antes.falta], [0, ['renda']]);
  await pool.query(
    `INSERT INTO "RespostasObjetivo" (id, "conversaId", chave, valor, "updatedAt") VALUES (gen_random_uuid(), $1, 'renda', 'ate_4000', now())`,
    [conversaId],
  );
  const depois = await consultar();
  assert.deepEqual([depois.itens.length, depois.falta], [1, undefined]);
});
