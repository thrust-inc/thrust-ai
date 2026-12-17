import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  apagarJobs,
  criarCanal,
  conversaDoLead,
  eventoMensagem,
  jobsDa,
  mensagensDa,
  receber,
  receberTexto,
} from '../conversa.ts';
import { ctxAdmin, inserirAviso, inserirLeadComConversa } from './apoio.ts';
import {
  criarDb,
  relogioFixo,
  assumirConversa,
  devolverAoAgente,
  responderComoHumano,
  listarConversas,
  obterConversa,
  arquivoDaMidia,
  pedirBuscaDaMidia,
  registrarFalhaDaBusca,
  gravarMidiaRecuperada,
  PRAZO_BUSCA_MIDIA_MS,
  VALIDADE_MIDIA_META_MS,
  ErroSemPermissao,
  JANELA_MS,
  LIMITE_TEXTO_RESPOSTA,
  type CtxUsuario,
  type EventoCanal,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let canal: Awaited<ReturnType<typeof criarCanal>>;
let ctx: CtxUsuario;
let conversaId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  canal = await criarCanal(pool);
  relogio = relogioFixo(T0);
  ctx = await ctxAdmin(db, relogio);
  await receberTexto(db, relogio, 'quero falar com uma pessoa');
  conversaId = (await conversaDoLead(pool)).id;
  await apagarJobs(pool);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const status = async () => (await conversaDoLead(pool)).status as string;
const comHumano = () =>
  pool.query(`UPDATE "Conversas" SET status = 'com_humano', "dataPrimeiraPassagem" = now() WHERE id = $1`, [
    conversaId,
  ]);
/** Com a data, a conversa aparece na aba Conversas sem ter passado pela equipe (A48). */
const real = (id = conversaId) => pool.query(`UPDATE "Conversas" SET "dataConversaReal" = now() WHERE id = $1`, [id]);
async function eventos(tipo: string) {
  return (await pool.query(`SELECT ator, "userId", "entidadeId" FROM "Eventos" WHERE tipo = $1`, [tipo])).rows;
}

test('assumir leva a conversa ativa para com_humano e grava em Eventos quem assumiu', async () => {
  const r = await assumirConversa(db, ctx, conversaId, relogio);
  assert.deepEqual(r, { ok: true });
  assert.equal(await status(), 'com_humano');
  assert.deepEqual(await eventos('conversa_assumida'), [
    { ator: 'usuario', userId: ctx.userId, entidadeId: conversaId },
  ]);
});

test('assumir uma conversa que já está com a equipe é recusado e não grava outro Evento', async () => {
  await comHumano();
  const r = await assumirConversa(db, ctx, conversaId, relogio);
  assert.deepEqual(r, { ok: false, codigo: 'estado_invalido' });
  assert.deepEqual(await eventos('conversa_assumida'), []);
});

test('devolver leva a conversa de com_humano para ativa e grava em Eventos quem devolveu', async () => {
  await comHumano();
  const r = await devolverAoAgente(db, ctx, conversaId, relogio);
  assert.deepEqual(r, { ok: true });
  assert.equal(await status(), 'ativa');
  assert.deepEqual(await eventos('conversa_devolvida'), [
    { ator: 'usuario', userId: ctx.userId, entidadeId: conversaId },
  ]);
});

test('a primeira passagem para a equipe fica gravada, e a segunda não muda a data (A48)', async () => {
  assert.deepEqual(await assumirConversa(db, ctx, conversaId, relogio), { ok: true });
  assert.deepEqual((await conversaDoLead(pool)).dataPrimeiraPassagem, T0);
  relogio.avancar(60_000);
  assert.deepEqual(await devolverAoAgente(db, ctx, conversaId, relogio), { ok: true });
  assert.deepEqual(await assumirConversa(db, ctx, conversaId, relogio), { ok: true });
  assert.deepEqual((await conversaDoLead(pool)).dataPrimeiraPassagem, T0);
});

test('devolver uma conversa que está com o agente é recusado', async () => {
  const r = await devolverAoAgente(db, ctx, conversaId, relogio);
  assert.deepEqual(r, { ok: false, codigo: 'estado_invalido' });
  assert.equal(await status(), 'ativa');
});

test('resposta humana aceita grava a mensagem com origem humano, pendente, e enfileira o envio', async () => {
  await comHumano();
  const r = await responderComoHumano(db, ctx, conversaId, '  Oi, Marina! Aqui é da equipe.  ', relogio);
  assert.ok(r.ok);
  const saida = await mensagensDa(pool, conversaId, 'saida');
  assert.deepEqual(
    saida.map((m) => [m.id, m.origem, m.texto, m.status, m.turnId]),
    [[r.mensagemId, 'humano', 'Oi, Marina! Aqui é da equipe.', 'pendente', null]],
  );
  assert.deepEqual(
    (await jobsDa(pool, 'enviarMensagem')).map((j) => j.payload),
    [{ mensagemId: r.mensagemId }],
  );
  assert.deepEqual(await eventos('resposta_humana'), [{ ator: 'usuario', userId: ctx.userId, entidadeId: conversaId }]);
});

test('resposta humana com a janela de 24 h fechada é bloqueada e nada é gravado', async () => {
  await comHumano();
  relogio.avancar(JANELA_MS);
  const r = await responderComoHumano(db, ctx, conversaId, 'Oi!', relogio);
  assert.deepEqual(r, { ok: false, codigo: 'janela_fechada' });
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
  assert.equal((await jobsDa(pool, 'enviarMensagem')).length, 0);
});

test('um minuto antes de a janela fechar, a resposta humana ainda sai', async () => {
  await comHumano();
  relogio.avancar(JANELA_MS - 60_000);
  assert.ok((await responderComoHumano(db, ctx, conversaId, 'Oi!', relogio)).ok);
});

test('a equipe só responde na conversa que está com ela', async () => {
  const r = await responderComoHumano(db, ctx, conversaId, 'Oi!', relogio);
  assert.deepEqual(r, { ok: false, codigo: 'estado_invalido' });
  assert.equal((await mensagensDa(pool, conversaId, 'saida')).length, 0);
});

test('texto vazio ou maior que o limite do WhatsApp é recusado', async () => {
  await comHumano();
  assert.deepEqual(await responderComoHumano(db, ctx, conversaId, '   ', relogio), {
    ok: false,
    codigo: 'parametro_invalido',
  });
  assert.deepEqual(await responderComoHumano(db, ctx, conversaId, 'a'.repeat(LIMITE_TEXTO_RESPOSTA + 1), relogio), {
    ok: false,
    codigo: 'parametro_invalido',
  });
});

test('sem a permissão, assumir, devolver e responder são recusados', async () => {
  await comHumano();
  const soVe: CtxUsuario = { ...ctx, permissoes: ['alertas.ver'] };
  await assert.rejects(responderComoHumano(db, soVe, conversaId, 'Oi!', relogio), ErroSemPermissao);
  await assert.rejects(devolverAoAgente(db, soVe, conversaId, relogio), ErroSemPermissao);
  await pool.query(`UPDATE "Conversas" SET status = 'ativa'`);
  await assert.rejects(assumirConversa(db, soVe, conversaId, relogio), ErroSemPermissao);
});

test('o tenant vem do ctx: conversa de lead a que o tenant não tem acesso não é lida nem alterada', async () => {
  await comHumano();
  const daIncorporadora: CtxUsuario = { ...ctx, tenantId: canal.tenantId };
  assert.deepEqual(await listarConversas(db, daIncorporadora, relogio), []);
  assert.equal(await obterConversa(db, daIncorporadora, conversaId, relogio), null);
  assert.deepEqual(await responderComoHumano(db, daIncorporadora, conversaId, 'Oi!', relogio), {
    ok: false,
    codigo: 'nao_encontrada',
  });
  assert.deepEqual(await devolverAoAgente(db, daIncorporadora, conversaId, relogio), {
    ok: false,
    codigo: 'nao_encontrada',
  });
  assert.equal(await status(), 'com_humano');

  // Com o acesso concedido ao tenant, a conversa aparece.
  const leadId = (await conversaDoLead(pool)).leadId;
  await pool.query(
    `INSERT INTO "AcessosLead" (id, "leadId", "tenantId", motivo, "produtoId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'agendou', $3, now())`,
    [leadId, canal.tenantId, canal.produtoId],
  );
  assert.equal((await listarConversas(db, daIncorporadora, relogio)).length, 1);
});

test('a lista traz as conversas com a equipe no topo, com o contador de avisos de handoff não vistos', async () => {
  const outra = await inserirLeadComConversa(pool, canal.waAccountId, '5511999990001', 'Paulo');
  await pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = $2 WHERE id = $1`, [
    outra.conversaId,
    new Date(T0.getTime() + 3600_000),
  ]);
  await real(outra.conversaId);
  await comHumano();
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId, tipo: 'handoff' });
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId, tipo: 'handoff' });

  const lista = await listarConversas(db, ctx, relogio);
  assert.deepEqual(
    lista.map((c) => [c.id, c.status, c.avisosNaoVistos]),
    [
      [conversaId, 'com_humano', 2],
      [outra.conversaId, 'ativa', 0],
    ],
  );
  assert.equal(lista[0]?.lead.nome, 'Marina');
  assert.equal(lista[0]?.ultimaMensagem?.texto, 'quero falar com uma pessoa');
  assert.equal(lista[0]?.janelaAberta, true);
});

test('entre as conversas com a equipe, quem espera há mais tempo vem primeiro, e as respondidas depois', async () => {
  /** Uma conversa com a equipe, com a última mensagem do lead ou nossa há tantos minutos. */
  const comEquipe = async (telefone: string, direcao: 'entrada' | 'saida', min: number) => {
    const { conversaId: id } = await inserirLeadComConversa(pool, canal.waAccountId, telefone);
    const em = new Date(T0.getTime() - min * 60_000);
    await pool.query(`UPDATE "Conversas" SET status = 'com_humano', "dataUltimaEntrada" = $2 WHERE id = $1`, [id, em]);
    await pool.query(
      `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, "createdAt", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, 'oi', $4, now())`,
      [id, direcao, direcao === 'entrada' ? 'lead' : 'humano', em],
    );
    return id;
  };
  await real(); // a do agente, a mais recente de todas
  const respondida = await comEquipe('5511999990001', 'saida', 1);
  const esperaPouco = await comEquipe('5511999990002', 'entrada', 5);
  const esperaMuito = await comEquipe('5511999990003', 'entrada', 120);
  const respondidaAntes = await comEquipe('5511999990004', 'saida', 60);
  // Chegou à equipe e ninguém abriu: a última mensagem é a do agente, e ela também espera.
  const naoAberta = await comEquipe('5511999990005', 'saida', 30);
  await inserirAviso(pool, { tenantId: ctx.tenantId, conversaId: naoAberta, tipo: 'handoff' });

  assert.deepEqual(
    (await listarConversas(db, ctx, relogio)).map((c) => c.id),
    [esperaMuito, naoAberta, esperaPouco, respondida, respondidaAntes, conversaId],
  );
});

test('a conversa aberta traz as mensagens na ordem, a hora em que a janela fecha e se dá para responder', async () => {
  await comHumano();
  const r = await responderComoHumano(db, ctx, conversaId, 'Oi, Marina!', relogio);
  assert.ok(r.ok);

  let c = await obterConversa(db, ctx, conversaId, relogio);
  assert.equal(c?.status, 'com_humano');
  assert.deepEqual(
    c?.mensagens.map((m) => [m.direcao, m.origem, m.texto]),
    [
      ['entrada', 'lead', 'quero falar com uma pessoa'],
      ['saida', 'humano', 'Oi, Marina!'],
    ],
  );
  assert.deepEqual(c?.janelaFechaEm, new Date(T0.getTime() + JANELA_MS));
  assert.equal(c?.janelaAberta, true);

  relogio.avancar(JANELA_MS);
  c = await obterConversa(db, ctx, conversaId, relogio);
  assert.equal(c?.janelaAberta, false);
});

test('a lista marca como aguardando só a conversa com a equipe em que a última mensagem é do lead', async () => {
  const aguardando = async () => (await listarConversas(db, ctx, relogio)).map((c) => c.aguardandoResposta);

  // Com o agente, a última mensagem é do lead, mas quem responde é o agente.
  await real();
  assert.deepEqual(await aguardando(), [false]);

  await comHumano();
  assert.deepEqual(await aguardando(), [true]);

  relogio.avancar(60_000);
  assert.ok((await responderComoHumano(db, ctx, conversaId, 'Oi, Marina!', relogio)).ok);
  assert.deepEqual(await aguardando(), [false]);
});

test('a lista e a conversa aberta trazem a marca atual de conversa real, e não a data', async () => {
  const marcas = async () => [
    (await listarConversas(db, ctx, relogio)).map((c) => c.conversaReal),
    (await obterConversa(db, ctx, conversaId, relogio))?.conversaReal,
  ];
  // Real alguma vez, mas o agente tirou a marca depois: fica em Conversas, sem a marca.
  await real();
  assert.deepEqual(await marcas(), [[false], false]);
  await pool.query(`UPDATE "Conversas" SET "conversaReal" = true WHERE id = $1`, [conversaId]);
  assert.deepEqual(await marcas(), [[true], true]);
});

test('a conversa aberta conta o aviso de indicação pendente entre os não vistos, e a lista não (A37)', async () => {
  await inserirAviso(pool, {
    tenantId: ctx.tenantId,
    conversaId,
    tipo: 'indicacao_pendente',
    payload: { motivo: 'pediu_outro_produto', produtoOrigemId: null },
  });
  await real();
  // É por este número que a tela marca os avisos como vistos quando alguém abre a conversa.
  assert.equal((await obterConversa(db, ctx, conversaId, relogio))?.avisosNaoVistos, 1);
  // Na lista do CHAT, o contador continua sendo o dos handoffs: a indicação tem a lista dela.
  assert.equal((await listarConversas(db, ctx, relogio))[0]?.avisosNaoVistos, 0);
});

/** O lead manda um áudio, que foi guardado, e um vídeo, que não é. Devolve os ids das duas mídias. */
async function receberMidias() {
  const comMidia = (tipo: string, waMediaId: string, mime: string): EventoCanal =>
    ({ ...eventoMensagem({ texto: '', data: relogio.agora() }), midia: { tipo, waMediaId, mime } }) as EventoCanal;
  await receber(db, relogio, comMidia('audio', 'media-audio', 'audio/ogg; codecs=opus'));
  relogio.avancar(1000);
  await receber(db, relogio, comMidia('video', 'media-video', 'video/mp4'));
  await pool.query(`UPDATE "Midias" SET "storageKey" = 'recebidas/c/audio.ogg' WHERE tipo = 'audio'`);
  await pool.query(`UPDATE "Midias" SET moderacao = '{violence}', "moderadaEm" = now() WHERE tipo = 'video'`);
  const { rows } = await pool.query(`SELECT id, tipo FROM "Midias"`);
  const id = (tipo: string) => rows.find((m) => m.tipo === tipo).id as string;
  return { audioId: id('audio'), videoId: id('video') };
}

test('a conversa aberta traz as mídias de cada mensagem, sem o endereço do arquivo', async () => {
  const { audioId, videoId } = await receberMidias();
  const c = await obterConversa(db, ctx, conversaId, relogio);
  assert.deepEqual(
    c?.mensagens.map((m) => [m.texto, m.midias]),
    [
      ['quero falar com uma pessoa', []],
      [
        '[o lead enviou um áudio]',
        [
          {
            id: audioId,
            tipo: 'audio',
            mime: 'audio/ogg; codecs=opus',
            disponivel: true,
            busca: null,
            moderada: false,
            moderacao: [],
          },
        ],
      ],
      [
        '[o lead enviou um vídeo]',
        [
          {
            id: videoId,
            tipo: 'video',
            mime: 'video/mp4',
            disponivel: false,
            busca: null,
            moderada: true,
            moderacao: ['violence'],
          },
        ],
      ],
    ],
  );
});

test('o arquivo da mídia só sai para quem enxerga a conversa, e só da mídia que é dela e foi guardada', async () => {
  const { audioId, videoId } = await receberMidias();
  assert.deepEqual(await arquivoDaMidia(db, ctx, { conversaId, midiaId: audioId }), {
    storageKey: 'recebidas/c/audio.ogg',
    mime: 'audio/ogg; codecs=opus',
  });
  assert.equal(await arquivoDaMidia(db, ctx, { conversaId, midiaId: videoId }), null, 'vídeo não é guardado');
  assert.equal(await arquivoDaMidia(db, ctx, { conversaId: crypto.randomUUID(), midiaId: audioId }), null);

  const daIncorporadora: CtxUsuario = { ...ctx, tenantId: canal.tenantId };
  assert.equal(await arquivoDaMidia(db, daIncorporadora, { conversaId, midiaId: audioId }), null);
});

/** O lead manda um áudio que ficou sem arquivo: o Controle pulou o agente. */
async function receberAudioSemArquivo(): Promise<string> {
  await comHumano();
  await receber(db, relogio, {
    ...eventoMensagem({ texto: '', data: relogio.agora() }),
    midia: { tipo: 'audio', waMediaId: 'media-audio', mime: 'audio/ogg' },
  } as EventoCanal);
  await apagarJobs(pool);
  const { rows } = await pool.query(`SELECT id FROM "Midias" WHERE tipo = 'audio'`);
  return rows[0].id as string;
}

async function buscaDoAudio(): Promise<string | null | undefined> {
  const c = await obterConversa(db, ctx, conversaId, relogio);
  return c?.mensagens.flatMap((m) => m.midias).find((m) => m.tipo === 'audio')?.busca;
}

test('áudio sem arquivo pode ser buscado na Meta: o pedido enfileira a busca e grava quem pediu', async () => {
  const midiaId = await receberAudioSemArquivo();
  assert.equal(await buscaDoAudio(), 'buscar');

  assert.deepEqual(await pedirBuscaDaMidia(db, ctx, { conversaId, midiaId }, relogio), { ok: true });
  assert.equal(await buscaDoAudio(), 'buscando');
  assert.deepEqual(
    (await jobsDa(pool, 'buscarMidia')).map((j) => j.payload),
    [{ midiaId }],
  );
  assert.deepEqual(
    (await pool.query(`SELECT ator, "userId", "entidadeId" FROM "Eventos" WHERE tipo = 'midia_buscada'`)).rows,
    [{ ator: 'usuario', userId: ctx.userId, entidadeId: midiaId }],
  );

  // Outro clique, ou outra pessoa, enquanto a busca roda: continua uma busca só.
  assert.deepEqual(await pedirBuscaDaMidia(db, ctx, { conversaId, midiaId }, relogio), { ok: true });
  assert.equal((await jobsDa(pool, 'buscarMidia')).length, 1);
});

test('a busca que falhou, ou que passou do prazo sem resposta, pode ser pedida de novo', async () => {
  const midiaId = await receberAudioSemArquivo();
  await pedirBuscaDaMidia(db, ctx, { conversaId, midiaId }, relogio);
  relogio.avancar(1000);
  await registrarFalhaDaBusca(db, midiaId, relogio);
  assert.equal(await buscaDoAudio(), 'falhou');

  await apagarJobs(pool);
  assert.deepEqual(await pedirBuscaDaMidia(db, ctx, { conversaId, midiaId }, relogio), { ok: true });
  assert.equal(await buscaDoAudio(), 'buscando');
  assert.equal((await jobsDa(pool, 'buscarMidia')).length, 1);

  relogio.avancar(PRAZO_BUSCA_MIDIA_MS + 1);
  assert.equal(await buscaDoAudio(), 'falhou', 'o job não respondeu: a equipe pode tentar de novo');
});

test('a mídia buscada aparece como guardada', async () => {
  const midiaId = await receberAudioSemArquivo();
  await pedirBuscaDaMidia(db, ctx, { conversaId, midiaId }, relogio);
  await gravarMidiaRecuperada(
    db,
    { midiaId, storageKey: 'recebidas/c/m.ogg', mime: 'audio/ogg', tamanho: 10 },
    relogio,
  );
  const c = await obterConversa(db, ctx, conversaId, relogio);
  const midia = c?.mensagens.flatMap((m) => m.midias).find((m) => m.id === midiaId);
  assert.deepEqual([midia?.disponivel, midia?.busca], [true, null]);

  await apagarJobs(pool);
  assert.deepEqual(await pedirBuscaDaMidia(db, ctx, { conversaId, midiaId }, relogio), { ok: true });
  assert.deepEqual(await jobsDa(pool, 'buscarMidia'), [], 'com o arquivo guardado, não há o que buscar');
});

test('depois do prazo da Meta a mídia expirou, e o pedido é recusado sem enfileirar nada', async () => {
  const midiaId = await receberAudioSemArquivo();
  relogio.avancar(VALIDADE_MIDIA_META_MS + 1);
  assert.equal(await buscaDoAudio(), 'expirada');
  assert.deepEqual(await pedirBuscaDaMidia(db, ctx, { conversaId, midiaId }, relogio), {
    ok: false,
    codigo: 'estado_invalido',
  });
  assert.deepEqual(await jobsDa(pool, 'buscarMidia'), []);
});

test('só busca áudio e imagem de conversa que o tenant enxerga', async () => {
  const { videoId } = await receberMidias();
  assert.deepEqual(await pedirBuscaDaMidia(db, ctx, { conversaId, midiaId: videoId }, relogio), {
    ok: false,
    codigo: 'nao_encontrada',
  });
  const midiaId = await receberAudioSemArquivo();
  assert.deepEqual(await pedirBuscaDaMidia(db, ctx, { conversaId: crypto.randomUUID(), midiaId }, relogio), {
    ok: false,
    codigo: 'nao_encontrada',
  });
  const daIncorporadora: CtxUsuario = { ...ctx, tenantId: canal.tenantId };
  assert.deepEqual(await pedirBuscaDaMidia(db, daIncorporadora, { conversaId, midiaId }, relogio), {
    ok: false,
    codigo: 'nao_encontrada',
  });
  assert.deepEqual(await jobsDa(pool, 'buscarMidia'), []);
});
