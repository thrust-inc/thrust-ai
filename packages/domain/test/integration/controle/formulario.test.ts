// O lead que chega pela mensagem pronta de um formulário (etapa 5 dos modelos de atendimento). Ele
// vem pelo link do WhatsApp, sem anúncio: é a mensagem que diz de qual produto é a conversa.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead, mensagensDa, MODELOS_DE_TESTE } from '../conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  controlarTurno,
  lerRespostas,
  modeloDaConversa,
  montarContextoConduzido,
  andamentoDaConversa,
  conferirModelosDosProdutos,
  importarProduto,
  lerArquivoProduto,
  lerModelosDeAtendimento,
  pastaDosModelos,
  CTX_AGENTE,
  type TurnoEmCurso,
} from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const T0 = new Date('2026-12-01T12:00:00Z');
let relogio: ReturnType<typeof relogioFixo>;
let produtoId: string;

const FORMULARIO = {
  codigo: 'quiz_teste',
  mensagens: [
    {
      resultado: 'pre_aprovado',
      inicio: 'Oi! Respondi o formulário e fui pré-aprovado.',
      fim: 'Quero agendar minha visita!',
    },
    {
      resultado: 'nao_aprovado',
      inicio: 'Oi! Respondi o formulário da casa nova.',
      fim: 'Quero falar com um especialista.',
      levaAoEspecialista: true,
    },
  ],
  respostas: [
    {
      chave: 'moradia',
      anotacao: false,
      trechos: [
        { texto: 'Moro de aluguel', valor: 'aluguel' },
        { texto: 'Moro em casa própria', valor: 'propria' },
      ],
    },
    {
      chave: 'renda',
      anotacao: false,
      trechos: [
        { texto: 'renda de até R$ 4.000', valor: 'ate_4000' },
        { texto: 'renda acima de R$ 4.000', valor: 'acima_4000' },
      ],
    },
    {
      chave: 'trabalho',
      anotacao: true,
      trechos: [
        { texto: 'CLT', valor: 'CLT' },
        { texto: 'renda informal', valor: 'renda informal' },
      ],
    },
  ],
};
const PRE =
  'Oi! Respondi o formulário e fui pré-aprovado. Moro de aluguel, renda de até R$ 4.000, CLT. Quero agendar minha visita!';
const NAO =
  'Oi! Respondi o formulário da casa nova. Moro em casa própria, renda acima de R$ 4.000, CLT. Quero falar com um especialista.';

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  produtoId = (await criarCanal(pool)).produtoId;
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste', formularios = $2 WHERE id = $1`, [
    produtoId,
    JSON.stringify([FORMULARIO]),
  ]);
  relogio = relogioFixo(T0);
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

/** Recebe a mensagem numa conversa sem produto, espera o debounce, pega o Turn e roda o Controle. */
async function turnoCom(texto: string) {
  await receberTexto(db, relogio, texto);
  const conversa = await conversaDoLead(pool);
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId: conversa.id, workerId: 'A', relogio });
  assert.ok(pego);
  const turno: TurnoEmCurso = { turnId: pego.id, workerId: 'A' };
  const decisao = await controlarTurno(db, turno, relogio, { modelos: MODELOS_DE_TESTE });
  return { turno, conversaId: conversa.id as string, decisao, conversa: await conversaDoLead(pool) };
}
const eventos = async (tipo: string) =>
  (await pool.query(`SELECT ator, dados FROM "Eventos" WHERE tipo = $1 ORDER BY "createdAt", id`, [tipo])).rows;
const respostas = (conversaId: string) => lerRespostas(db.cliente(CTX_AGENTE), conversaId);

test('o pré-aprovado: a conversa passa a ser do produto do formulário, com as respostas registradas, e vai ao agente', async () => {
  const { decisao, conversa, conversaId } = await turnoCom(PRE);
  assert.equal(decisao.acao, 'agente');
  assert.equal(conversa.produtoAtivoId, produtoId);
  assert.equal(conversa.status, 'ativa');
  assert.deepEqual(await respostas(conversaId), { moradia: 'aluguel', renda: 'ate_4000', trabalho: 'CLT' });
  const [mensagem] = await mensagensDa(pool, conversaId, 'entrada');
  assert.equal(mensagem.formulario, 'quiz_teste:pre_aprovado');
  assert.deepEqual(await eventos('formulario_reconhecido'), [
    { ator: 'sistema', dados: { formulario: 'quiz_teste', resultado: 'pre_aprovado', produtoId } },
  ]);
});

test('o agente recebe só o que falta, e sabe que as respostas vieram do formulário', async () => {
  const { turno, conversaId } = await turnoCom(PRE);
  const cliente = db.cliente(CTX_AGENTE);
  const conduzido = (await modeloDaConversa(cliente, conversaId, MODELOS_DE_TESTE))!;
  const turn = await cliente.turns.findUniqueOrThrow({ where: { id: turno.turnId } });
  const { contexto, ferramentas } = await montarContextoConduzido(
    cliente,
    { conversaId, produtoId: conduzido.produtoId },
    conduzido.modelo,
    relogio.agora(),
    { id: turn.id, trigger: 'mensagem_lead', visitaId: null },
  );
  assert.equal(contexto.atendimento.objetivoDaVez?.chave, 'nome');
  assert.deepEqual(
    contexto.atendimento.pendentes.map((o) => o.chave),
    ['nome', 'convite'],
  );
  assert.ok(ferramentas.includes('registrarResposta'));
  assert.deepEqual(contexto.formulario, {
    resultado: 'pre_aprovado',
    orientacao: 'Resuma numa frase o que o formulário trouxe, para a pessoa corrigir.',
  });
});

test('o não aprovado vai direto para a equipe, com o motivo da resposta, sem mensagem ao lead', async () => {
  const { decisao, conversa, conversaId } = await turnoCom(NAO);
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'formulario' });
  assert.equal(conversa.status, 'com_humano');
  assert.equal(conversa.produtoAtivoId, produtoId);
  assert.deepEqual(await respostas(conversaId), { moradia: 'propria', renda: 'acima_4000', trabalho: 'CLT' });
  assert.deepEqual(await mensagensDa(pool, conversaId, 'saida'), []);
  const [passagem] = await eventos('handoff');
  assert.equal(passagem.ator, 'sistema');
  assert.equal(passagem.dados.motivo, 'imovel_proprio');
  assert.equal(passagem.dados.formulario, 'quiz_teste');
  const avisos = (await pool.query(`SELECT tipo FROM "Notificacoes"`)).rows;
  assert.deepEqual(avisos, [{ tipo: 'handoff' }]);
});

test('mensagem de formulário que nenhum produto conhece segue o caminho normal e fica registrada', async () => {
  const { decisao, conversa } = await turnoCom('Oi! Respondi o formulário do Feirão de outono. Quero saber mais.');
  // Sem produto, o caminho normal é a equipe.
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'sem_modelo' });
  assert.equal(conversa.status, 'com_humano');
  assert.equal((await eventos('formulario_desconhecido')).length, 1);
});

test('mensagem comum não mexe no produto nem nas respostas', async () => {
  const { conversa, conversaId } = await turnoCom('oi, quero saber do apartamento');
  assert.equal(conversa.produtoAtivoId, null);
  assert.deepEqual(await respostas(conversaId), {});
  assert.deepEqual(await eventos('formulario_reconhecido'), []);
});

test('produto inativo não tem o formulário reconhecido', async () => {
  await pool.query(`UPDATE "Produtos" SET status = 'pausado' WHERE id = $1`, [produtoId]);
  const { conversa } = await turnoCom(PRE);
  assert.equal(conversa.produtoAtivoId, null);
});

// O caso real: o quiz do Joy Lapa, com o catálogo e o modelo MCMV do repositório.
test('Joy Lapa: o pré-aprovado do quiz fica só com o nome e o imóvel ou subsídio antes do convite', async () => {
  const arquivo = lerArquivoProduto(
    JSON.parse(readFileSync(new URL('../../../catalogo/joy-lapa.json', import.meta.url), 'utf8')),
  );
  const joy = (await importarProduto(db, arquivo, relogio)).produtoId;
  const modelos = lerModelosDeAtendimento(pastaDosModelos());
  // O que a subida confere: as respostas do quiz são opções dos objetivos do MCMV.
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = NULL, formularios = NULL WHERE id = $1`, [produtoId]);
  await conferirModelosDosProdutos(db.cliente(), modelos);

  await receberTexto(
    db,
    relogio,
    'Oi! Respondi o formulário do Feirão Joy Lapa e meu resultado foi pré-aprovado. Moro de aluguel, vou comprar somando renda, renda de R$ 4.000 a R$ 6.000, renda informal. Quero agendar minha visita ao decorado!',
  );
  const conversa = await conversaDoLead(pool);
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId: conversa.id, workerId: 'A', relogio });
  assert.ok(pego);
  const decisao = await controlarTurno(db, { turnId: pego.id, workerId: 'A' }, relogio, { modelos });
  assert.equal(decisao.acao, 'agente');
  assert.equal((await conversaDoLead(pool)).produtoAtivoId, joy);
  assert.deepEqual(await respostas(conversa.id), {
    moradia: 'aluguel',
    compra: 'com_alguem',
    renda: 'de_4000_a_6000',
    trabalho: 'renda informal',
  });
  const andamento = await andamentoDaConversa(db.cliente(CTX_AGENTE), conversa.id, modelos);
  assert.deepEqual(andamento?.pendentes, ['nome', 'imovel_subsidio', 'primeira_duvida', 'convite', 'dia_periodo']);
  assert.equal(andamento?.passagem, null);
});

test('Joy Lapa: o não aprovado do quiz, com renda acima do teto, chega ao especialista com o motivo', async () => {
  const arquivo = lerArquivoProduto(
    JSON.parse(readFileSync(new URL('../../../catalogo/joy-lapa.json', import.meta.url), 'utf8')),
  );
  await importarProduto(db, arquivo, relogio);
  const modelos = lerModelosDeAtendimento(pastaDosModelos());
  await receberTexto(
    db,
    relogio,
    'Oi! Respondi o formulário do Feirão da casa nova. Moro de aluguel, vou comprar sozinho(a), renda acima de R$ 9.000, CLT. Quero falar com um especialista sobre outras opções para o meu perfil.',
  );
  const conversa = await conversaDoLead(pool);
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId: conversa.id, workerId: 'A', relogio });
  assert.ok(pego);
  const decisao = await controlarTurno(db, { turnId: pego.id, workerId: 'A' }, relogio, { modelos });
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'formulario' });
  assert.equal((await conversaDoLead(pool)).status, 'com_humano');
  assert.equal((await eventos('handoff'))[0].dados.motivo, 'renda_acima_do_teto');
});

test('casa própria e renda acima do teto: os dois motivos ficam registrados, e nenhum volta a ser devido', async () => {
  await pool.query(
    `UPDATE "Produtos" SET formularios = jsonb_set(formularios, '{0,respostas,1,trechos,1,valor}', '"acima_4000"') WHERE id = $1`,
    [produtoId],
  );
  const { conversaId } = await turnoCom(NAO);
  const motivos = (await eventos('handoff')).map((e) => e.dados.motivo);
  assert.equal(motivos[0], 'imovel_proprio');
  const andamento = await andamentoDaConversa(db.cliente(CTX_AGENTE), conversaId, MODELOS_DE_TESTE);
  assert.equal(andamento?.passagem, null);
  assert.equal((await pool.query(`SELECT count(*)::int AS n FROM "Notificacoes"`)).rows[0].n, 1);
});

test('na conversa que já está com a equipe, o formulário ainda grava o produto e as respostas', async () => {
  await receberTexto(db, relogio, 'oi');
  await pool.query(`UPDATE "Conversas" SET status = 'com_humano'`);
  await pool.query(`UPDATE "Turns" SET status = 'ok'`);
  relogio.avancar(60_000);
  const { decisao, conversa, conversaId } = await turnoCom(PRE);
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'com_humano' });
  assert.equal(conversa.produtoAtivoId, produtoId);
  assert.deepEqual(await respostas(conversaId), { moradia: 'aluguel', renda: 'ate_4000', trabalho: 'CLT' });
});

test('acento decomposto, como alguns teclados mandam, não impede a leitura', async () => {
  const { conversa } = await turnoCom(PRE.normalize('NFD'));
  assert.equal(conversa.produtoAtivoId, produtoId);
});
