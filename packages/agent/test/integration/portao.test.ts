// Portão de triagem (A46) no turno inteiro: ENTRADA, Controle, regras, verificador falso e agente
// roteirizado. O que se confere é o que o lead recebe e o que fica gravado.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../domain/test/integration/banco.ts';
import {
  apagarJobs,
  criarCanal,
  conversaDoLead,
  eventoMensagem,
  jobsDa,
  mensagensDa,
  receber,
  receberTexto,
} from '../../../domain/test/integration/conversa.ts';
import { ctxAdmin } from '../../../domain/test/integration/painel/apoio.ts';
import {
  assumirConversa,
  controlarTurno,
  criarDb,
  devolverAoAgente,
  devolverTurno,
  liberarParaAgente,
  pegarTurnPendente,
  relogioFixo,
  type EventoCanal,
  type TurnoEmCurso,
} from '@thrust/domain';
import {
  modeloRoteirizado,
  rodarAgente,
  type LeituraDoVerificador,
  type ModeloRoteirizado,
  type PedidoVerificador,
  type Verificador,
} from '../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
const PERGUNTA = 'Hoje você mora de aluguel ou já tem imóvel próprio?';
const GERAL = 'Você procura um imóvel para morar ou para investir?';
const ABRE = `Oi! Aqui é o atendimento do Residencial Teste. Para eu te ajudar do jeito certo, me conta: hoje você mora de aluguel ou já tem imóvel próprio?`;
const ANUNCIO = { referral: { sourceId: 'ad-1', ctwaClid: 'clid-1' } };
const PRONTA = 'Olá! Posso ter mais informações sobre isso?';
let relogio: ReturnType<typeof relogioFixo>;
let canal: Awaited<ReturnType<typeof criarCanal>>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  relogio = relogioFixo(T0);
  await pool.query(`UPDATE "Produtos" SET portao = true, "perguntaPortao" = $1`, [PERGUNTA]);
  await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "produtoId", "mensagemPronta", "updatedAt") VALUES (gen_random_uuid(), 'ad-1', $1, $2, now())`,
    [canal.produtoId, PRONTA],
  );
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

type Leitura = Partial<LeituraDoVerificador>;
const USO = { tokensEntrada: 300, tokensSaida: 20 };

/** Verificador falso: devolve a leitura dada, e falha se for chamado sem nenhuma. */
function verificador(leitura?: Leitura | Error, durante?: () => Promise<unknown>) {
  const pedidos: PedidoVerificador[] = [];
  const v: Verificador = {
    nome: 'verificador-falso',
    async verificar(pedido) {
      pedidos.push(pedido);
      await durante?.();
      if (leitura instanceof Error) throw leitura;
      if (!leitura) assert.fail(`o verificador não devia ser chamado: ${pedido.textos.join(' | ')}`);
      return { leitura: { resultado: 'nao_respondeu', respondeuTambem: false, nome: null, ...leitura }, uso: USO };
    },
  };
  return { v, pedidos };
}

async function pegar(): Promise<TurnoEmCurso> {
  relogio.avancar(6_000);
  const pego = await pegarTurnPendente(db, { conversaId: (await conversaDoLead(pool)).id, workerId: 'w', relogio });
  assert.ok(pego, 'deveria haver um turno pendente');
  return { turnId: pego.id, workerId: 'w' };
}

const RESPOSTA = 'Resposta do agente.';
async function rodar(turno: TurnoEmCurso, leitura?: Leitura | Error, durante?: () => Promise<unknown>) {
  const modelo: ModeloRoteirizado = modeloRoteirizado([
    [{ nome: 'responder', argumentos: { texto: RESPOSTA, conversaReal: false } }],
    [],
  ]);
  const { v, pedidos } = verificador(leitura, durante);
  let digitou = 0;
  const controle = await controlarTurno(db, turno, relogio);
  if (controle.acao === 'pular') return { controle, modelo, pedidos, digitou, status: 'pulado' };
  const fim = await rodarAgente({ db, modelo, verificador: v, relogio }, turno, { aoAtender: () => void digitou++ });
  return { controle, modelo, pedidos, digitou, status: fim.status };
}

/** O lead escreve, e o turno dele roda. Devolve o que saiu para ele neste turno. */
async function lead(texto: string | string[], leitura?: Leitura | Error, extra = {}) {
  const antes = (await saidas()).length;
  for (const [i, t] of [texto].flat().entries()) await receberTexto(db, relogio, t, i === 0 ? extra : {});
  const r = await rodar(await pegar(), leitura);
  return { ...r, recebeu: (await saidas()).slice(antes) };
}

const conversa = () => conversaDoLead(pool);
const saidas = async () => {
  const c = await conversa();
  return c ? (await mensagensDa(pool, c.id, 'saida')).map((m) => m.texto as string) : [];
};
const eventosMeta = async () =>
  (await pool.query(`SELECT "eventName" FROM "EventosMeta" ORDER BY id`)).rows.map((e) => e.eventName);
const auditoria = async () =>
  (await pool.query(`SELECT tipo FROM "Eventos" WHERE tipo LIKE 'portao%' ORDER BY "createdAt", id`)).rows.map(
    (e) => e.tipo,
  );
const nome = async () => (await pool.query(`SELECT "nomePreferido" FROM "Leads"`)).rows[0].nomePreferido;
const contexto = (m: ModeloRoteirizado) => {
  const item = m.pedidos[0]!.entrada.at(-1)!;
  assert.ok(item.tipo === 'mensagem');
  return JSON.parse(item.texto.replace('# Contexto do turno\n\n', ''));
};

test('o caminho completo: pergunta do produto, pergunta do nome e agente com a triagem', async () => {
  let r = await lead(PRONTA, undefined, ANUNCIO);
  assert.deepEqual(r.recebeu, [ABRE]);
  assert.equal(r.modelo.pedidos.length, 0, 'o agente não roda');
  assert.equal((await conversa()).etapaPortao, 'pergunta');
  assert.deepEqual(await eventosMeta(), []);

  r = await lead('moro de aluguel', { resultado: 'respondeu' });
  assert.deepEqual(r.pedidos, [
    { etapa: 'pergunta', pergunta: PERGUNTA, nomeOferecido: null, textos: ['moro de aluguel'] },
  ]);
  assert.deepEqual(r.recebeu, ['Entendi! Posso te chamar de Marina? Se preferir outro nome, é só me dizer.']);
  assert.equal((await conversa()).conversaReal, false);

  const quando = new Date(relogio.agora().getTime() + 6_000);
  r = await lead('pode');
  assert.equal(r.pedidos.length, 0, 'a confirmação não gasta modelo');
  assert.deepEqual(r.recebeu, [RESPOSTA]);
  assert.deepEqual(contexto(r.modelo).triagem, {
    nomePreferido: 'Marina',
    pergunta: PERGUNTA,
    resposta: 'moro de aluguel',
    motivoDaAbertura: 'respondeu',
  });
  const c = await conversa();
  assert.equal(c.etapaPortao, 'aberto');
  assert.deepEqual(c.dataAberturaPortao, quando);
  // O agente disse false no mesmo turno, e a marca do portão fica.
  assert.equal(c.conversaReal, true);
  assert.deepEqual(c.dataConversaReal, quando);
  assert.deepEqual(await eventosMeta(), ['LeadSubmitted', 'ViewContent']);
  assert.equal(await nome(), 'Marina');
  assert.deepEqual(await auditoria(), ['portao_pergunta_enviada', 'portao_pergunta_enviada', 'portao_aberto']);

  // Aberto, o portão não volta: nem com outro anúncio.
  r = await lead('oi', undefined, ANUNCIO);
  assert.deepEqual(r.recebeu, [RESPOSTA]);
});

test('as mensagens do portão saem como sistema, entram na fila e encerram o turno', async () => {
  await receberTexto(db, relogio, PRONTA, ANUNCIO);
  const turno = await pegar();
  await apagarJobs(pool);
  await rodar(turno);
  const [m] = await mensagensDa(pool, (await conversa()).id, 'saida');
  assert.deepEqual([m.origem, m.status, m.turnId], ['sistema', 'pendente', turno.turnId]);
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: m.id }],
  );
  const t = (await pool.query(`SELECT status, "tokensEntrada" FROM "Turns"`)).rows[0];
  assert.deepEqual(t, { status: 'ok', tokensEntrada: null });
});

test('as primeiras mensagens da spec', async (t) => {
  const casos: [string, string | string[], Leitura | undefined, string, string][] = [
    ['interesse genérico', 'queria saber mais', {}, 'pergunta', ABRE],
    [
      'apresentação',
      'sou a Marina, queria saber mais',
      { nome: 'Marina' },
      'pergunta',
      ABRE.replace('Oi!', 'Oi, Marina!'),
    ],
    [
      'resposta antes da pergunta',
      'moro de aluguel e quero sair',
      { resultado: 'respondeu' },
      'nome',
      'Entendi! Posso te chamar de Marina? Se preferir outro nome, é só me dizer.',
    ],
    [
      'pergunta junto da pronta',
      [PRONTA, 'quanto é a entrada?'],
      { resultado: 'pergunta_concreta' },
      'aberto',
      RESPOSTA,
    ],
    ['atendente', 'quero falar com um atendente', { resultado: 'outro_pedido' }, 'aberto', RESPOSTA],
    ['verificador fora do ar', 'sei lá', new Error('timeout') as never, 'aberto', RESPOSTA],
  ];
  for (const [nomeDoCaso, texto, leitura, etapa, recebe] of casos) {
    await t.test(nomeDoCaso, async () => {
      await pool.query(`TRUNCATE "Leads", "EventosMeta" CASCADE`);
      relogio.avancar(60_000);
      const r = await lead(texto, leitura, ANUNCIO);
      assert.deepEqual(r.recebeu, [recebe]);
      const c = await conversa();
      assert.equal(c.etapaPortao, etapa);
      assert.equal(c.conversaReal, false, 'abre sem a marca');
      assert.deepEqual(await eventosMeta(), []);
    });
  }
});

test('a mensagem vazia não vai ao verificador, nem quando chega junto de outra', async () => {
  const r = await lead([PRONTA, 'oi', 'kkk', 'quanto é a entrada?'], { resultado: 'pergunta_concreta' }, ANUNCIO);
  assert.deepEqual(r.pedidos, [
    { etapa: 'pendente', pergunta: PERGUNTA, nomeOferecido: null, textos: ['quanto é a entrada?'] },
  ]);
  assert.deepEqual(
    contexto(r.modelo).triagem,
    { nomePreferido: null, pergunta: null, resposta: null, motivoDaAbertura: 'pergunta_concreta' },
    'a pergunta que não foi enviada não aparece para o agente',
  );
  assert.deepEqual(await auditoria(), ['portao_aberto']);
});

test('a falha do verificador abre o portão e fica registrada, com o modelo e os tokens à parte do agente', async () => {
  let r = await lead('sei lá', new Error('timeout'), ANUNCIO);
  assert.equal(contexto(r.modelo).triagem.motivoDaAbertura, 'verificador_falhou');
  assert.deepEqual(await auditoria(), ['portao_verificador_falhou', 'portao_aberto']);

  await pool.query(`TRUNCATE "Leads", "Turns" CASCADE`);
  r = await lead('tenho interesse', {}, ANUNCIO);
  const t = (
    await pool.query(`SELECT "tokensPortaoEntrada" e, "tokensPortaoSaida" s, "modeloPortao" m, modelo FROM "Turns"`)
  ).rows[0];
  assert.deepEqual(t, { e: 300, s: 20, m: 'verificador-falso', modelo: null });
});

test('sem resposta: reformula uma vez, silencia e segue quando o lead responde', async () => {
  await lead(PRONTA, undefined, ANUNCIO);
  let r = await lead('kkk');
  assert.deepEqual(r.recebeu, [
    `Só para eu entender o que você procura: ${PERGUNTA[0]!.toLowerCase()}${PERGUNTA.slice(1)}`,
  ]);
  assert.equal(r.digitou, 1);
  for (let i = 0; i < 2; i++) {
    r = await lead('oi');
    assert.deepEqual([r.recebeu, r.status, r.digitou], [[], 'ok', 0], 'silêncio, sem "digitando"');
  }
  assert.equal((await conversa()).tentativasPortao, 2);
  assert.deepEqual((await auditoria()).slice(1), ['portao_reformulada', 'portao_silencio', 'portao_silencio']);

  r = await lead('moro com a minha mãe', { resultado: 'respondeu' });
  assert.equal(r.recebeu.length, 1);
  const c = await conversa();
  assert.deepEqual([c.etapaPortao, c.tentativasPortao, c.respostaPortao], ['nome', 0, 'moro com a minha mãe']);

  r = await lead('qual nome?', {});
  assert.deepEqual(r.recebeu, ['Só para eu saber como falar com você: qual nome você prefere que eu use?']);
});

test('o nome: o oferecido vale mesmo com o perfil trocado, e o que o lead não escreveu é recusado', async () => {
  await lead(PRONTA, undefined, ANUNCIO);
  await lead('aluguel', { resultado: 'respondeu' });
  await lead('valor', { resultado: 'respondeu', nome: 'Fulano' }, { nome: 'Loja da Esquina' });
  assert.equal((await conversa()).etapaPortao, 'nome', 'ninguém escreveu Fulano');
  await lead('sim', undefined, { nome: 'Loja da Esquina' });
  assert.equal(await nome(), 'Marina');
});

test('perfil que não parece nome recebe a pergunta aberta, e um "sim" solto não vira nome', async () => {
  const perfil = { nome: 'Vendas 2' };
  await lead(PRONTA, undefined, { ...ANUNCIO, ...perfil });
  let r = await lead('aluguel', { resultado: 'respondeu' }, perfil);
  assert.deepEqual(r.recebeu, ['Entendi! E como posso te chamar?']);
  r = await lead('sim', {}, perfil);
  assert.equal((await conversa()).etapaPortao, 'nome');
  r = await lead('me chama de ju', undefined, perfil);
  assert.deepEqual(r.recebeu, [RESPOSTA]);
  assert.equal(await nome(), 'Ju');
});

test('quem já se apresentou não ouve a pergunta do nome', async () => {
  await lead('oi, sou a Marina', { nome: 'Marina' }, ANUNCIO);
  const r = await lead('moro de aluguel', { resultado: 'respondeu' });
  assert.deepEqual(r.recebeu, [RESPOSTA]);
  assert.equal((await conversa()).conversaReal, true);
});

test('quando o portão não vale, o agente atende como antes, sem triagem no contexto', async (t) => {
  const casos: [string, () => Promise<unknown>, object][] = [
    ['chave do produto desligada', () => pool.query(`UPDATE "Produtos" SET portao = false`), ANUNCIO],
    ['sem anúncio e com a chave do número desligada', async () => {}, {}],
    ['anúncio sem produto e com a chave do número desligada', async () => {}, { referral: { sourceId: 'ad-novo' } }],
  ];
  for (const [caso, preparar, extra] of casos) {
    await t.test(caso, async () => {
      await pool.query(`TRUNCATE "Leads" CASCADE`);
      await preparar();
      relogio.avancar(60_000);
      const r = await lead('oi', undefined, extra);
      assert.deepEqual(r.recebeu, [RESPOSTA]);
      assert.equal(r.controle.acao === 'agente' && r.controle.noPortao, false);
      assert.ok(!('triagem' in contexto(r.modelo)));
      assert.deepEqual([(await conversa()).etapaPortao, await auditoria()], ['aberto', []]);
      // Ligar a chave depois não põe no portão a conversa que já começou.
      await pool.query(`UPDATE "Produtos" SET portao = true`);
      assert.deepEqual((await lead('oi')).recebeu, [RESPOSTA]);
    });
  }
});

test('sem produto, com ou sem anúncio, vale a pergunta geral do número', async () => {
  await pool.query(`UPDATE "WaAccounts" SET portao = true, "perguntaPortao" = $1`, [GERAL]);
  const esperado =
    'Oi! Para eu te ajudar do jeito certo, me conta: você procura um imóvel para morar ou para investir?';
  assert.deepEqual((await lead('oi')).recebeu, [esperado]);
  await pool.query(`TRUNCATE "Leads" CASCADE`);
  relogio.avancar(60_000);
  assert.deepEqual((await lead('oi', undefined, { referral: { sourceId: 'ad-novo' } })).recebeu, [esperado]);

  // O produto que chega no meio não muda a pergunta feita, e a resposta continua valendo.
  await pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $1`, [canal.produtoId]);
  const r = await lead('morar', { resultado: 'respondeu' });
  assert.equal(r.pedidos[0]!.pergunta, GERAL);
  assert.equal((await conversa()).etapaPortao, 'nome');
});

test('anúncio novo no meio do portão: pergunta só o que falta, com o produto atual', async () => {
  await lead('sou a Marina', { nome: 'Marina' }, ANUNCIO);
  await lead('kkk');
  // O mesmo produto: a pergunta é refeita inteira, e não a reformulação.
  let r = await lead(PRONTA, undefined, ANUNCIO);
  assert.deepEqual(r.recebeu, [ABRE.replace('Oi!', 'Oi, Marina!')]);
  assert.equal((await conversa()).tentativasPortao, 0);

  // Com a resposta dada e o nome faltando, outro produto zera a resposta; o mesmo, não.
  await pool.query(`UPDATE "Leads" SET "nomePreferido" = NULL`);
  await lead('aluguel', { resultado: 'respondeu' });
  r = await lead(PRONTA, undefined, ANUNCIO);
  assert.match(r.recebeu[0]!, /^Entendi! Posso te chamar/);
  const outro = (
    await pool.query(
      `INSERT INTO "Produtos" (id, "tenantId", nome, status, portao, "perguntaPortao", "financiamentosAceitos", "regioesAtendidas", "updatedAt")
       VALUES (gen_random_uuid(), $1, 'Outro', 'ativo', true, 'Para morar?', '{}', '{}', now()) RETURNING id`,
      [canal.tenantId],
    )
  ).rows[0].id;
  await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), 'ad-2', $1, now())`,
    [outro],
  );
  r = await lead('oi', undefined, { referral: { sourceId: 'ad-2' } });
  assert.deepEqual(r.recebeu, [
    'Oi! Aqui é o atendimento do Outro. Para eu te ajudar do jeito certo, me conta: para morar?',
  ]);
  assert.equal((await conversa()).respostaPortao, null);
});

test('mensagem nova durante o turno: ele é substituído, e o seguinte lê tudo o que o lead disse', async () => {
  await lead(PRONTA, undefined, ANUNCIO);
  await receberTexto(db, relogio, 'moro de aluguel');
  const antes = (await saidas()).length;
  let r = await rodar(await pegar(), { resultado: 'respondeu' }, async () => {
    relogio.avancar(1_000);
    await receberTexto(db, relogio, 'com a minha irmã');
  });
  assert.equal(r.status, 'substituido');
  assert.equal((await saidas()).length, antes);
  assert.equal((await conversa()).etapaPortao, 'pergunta');
  r = await rodar(await pegar(), { resultado: 'respondeu' });
  assert.deepEqual(r.pedidos[0]!.textos, ['moro de aluguel', 'com a minha irmã']);
  assert.equal((await conversa()).respostaPortao, 'moro de aluguel\ncom a minha irmã');
});

test('na etapa do nome sem a pergunta enviada, desligar a chave não tira a conversa do portão', async () => {
  await lead('moro de aluguel e quero sair', { resultado: 'respondeu' }, ANUNCIO);
  assert.deepEqual([(await conversa()).etapaPortao, (await conversa()).perguntaPortao], ['nome', null]);
  await pool.query(`UPDATE "Produtos" SET portao = false`);
  const r = await lead('Ju', { resultado: 'respondeu', nome: 'Ju' });
  assert.equal(contexto(r.modelo).triagem.resposta, 'moro de aluguel e quero sair');
  assert.equal((await conversa()).conversaReal, true);
});

test('a conversa que o agente já atendeu, criada pela versão anterior no deploy, não entra no portão', async () => {
  await pool.query(`UPDATE "Produtos" SET portao = false`);
  await lead('oi', undefined, ANUNCIO);
  await pool.query(`UPDATE "Produtos" SET portao = true`);
  await pool.query(`UPDATE "Conversas" SET "etapaPortao" = 'pendente'`);
  const r = await lead('oi');
  assert.deepEqual(r.recebeu, [RESPOSTA]);
  assert.equal((await conversa()).etapaPortao, 'aberto');
});

test('o turno devolvido antes de gravar roda de novo e pergunta uma vez só', async () => {
  await receberTexto(db, relogio, PRONTA, ANUNCIO);
  await devolverTurno(db, await pegar(), relogio);
  await rodar(await pegar());
  assert.deepEqual(await saidas(), [ABRE]);
});

test('o Controle vem antes: opt-out e conversa com a equipe não passam pelo portão', async () => {
  await lead(PRONTA, undefined, ANUNCIO);
  let r = await lead('parar');
  assert.equal(r.status, 'pulado');
  r = await lead('sim');
  assert.equal(r.status, 'pulado');
  assert.equal((await conversa()).etapaPortao, 'pergunta');
});

test('nudge não passa pelo portão', async () => {
  await lead(PRONTA, undefined, ANUNCIO);
  await pool.query(
    `INSERT INTO "Turns" (id, "conversaId", trigger, status, "runAt", "updatedAt") VALUES (gen_random_uuid(), $1, 'nudge', 'pendente', $2, now())`,
    [(await conversa()).id, relogio.agora()],
  );
  const r = await rodar(await pegar());
  assert.equal(r.modelo.pedidos.length > 0, true);
  assert.equal((await conversa()).etapaPortao, 'pergunta');
});

test('mídia que o agente não lê conta como vazia', async () => {
  await receber(db, relogio, {
    ...eventoMensagem({ texto: '', data: relogio.agora(), ...ANUNCIO }),
    midia: { tipo: 'figurinha', waMediaId: 'm', mime: 'image/webp' },
  } as EventoCanal);
  await rodar(await pegar());
  assert.deepEqual(await saidas(), [ABRE]);
});

test('a equipe que assume abre o portão, e o agente atende depois da devolução', async () => {
  await lead(PRONTA, undefined, ANUNCIO);
  const ctx = await ctxAdmin(db, relogio);
  const { id } = await conversa();
  assert.ok((await assumirConversa(db, ctx, id, relogio)).ok);
  assert.ok((await devolverAoAgente(db, ctx, id, relogio)).ok);
  const r = await lead('e aí');
  assert.deepEqual(r.recebeu, [RESPOSTA]);
  assert.equal(contexto(r.modelo).triagem.motivoDaAbertura, 'equipe');
});

test('liberar para o agente responde na hora a quem estava em silêncio', async () => {
  await lead(PRONTA, undefined, ANUNCIO);
  await lead('kkk');
  await lead('moro por aí', {});
  const ctx = await ctxAdmin(db, relogio);
  const antes = (await saidas()).length;
  assert.deepEqual(await liberarParaAgente(db, ctx, (await conversa()).id, relogio), {
    ok: true,
    agente: 'responde_agora',
  });
  const r = await rodar(await pegar());
  assert.deepEqual((await saidas()).slice(antes), [RESPOSTA]);
  assert.equal(r.pedidos.length, 0);
  assert.equal((await conversa()).conversaReal, false);
});
