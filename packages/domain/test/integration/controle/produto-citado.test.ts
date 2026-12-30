// O lead sem produto que cita um pelo nome: a conversa passa a ser dele, em qualquer turno. Se ela só
// foi para a equipe por falta de produto e ninguém respondeu, o agente assume.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import { criarCanal, receberTexto, conversaDoLead, MODELOS_DE_TESTE } from '../conversa.ts';
import { criarDb, relogioFixo, pegarTurnPendente, controlarTurno } from '../../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
let relogio: ReturnType<typeof relogioFixo>;
let produtoId: string;
let tenantId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  ({ produtoId, tenantId } = await criarCanal(pool));
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste', "nomesAceitos" = $2 WHERE id = $1`, [
    produtoId,
    ['Residencial Teste'],
  ]);
  relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

async function criarProduto(nome: string, status = 'ativo'): Promise<string> {
  const { rows } = await pool.query(
    `INSERT INTO "Produtos" (id, "tenantId", nome, status, "nomesAceitos", "financiamentosAceitos", "regioesAtendidas", "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, $3::"StatusProduto", ARRAY[$2], '{}', '{}', now()) RETURNING id`,
    [tenantId, nome, status],
  );
  return rows[0].id;
}

/** Recebe as mensagens, espera o debounce, pega o Turn e roda o Controle. */
async function turnoCom(textos: string | string[], opcoes: { agentePausado?: boolean } = {}) {
  relogio.avancar(60_000);
  for (const texto of [textos].flat()) {
    await receberTexto(db, relogio, texto);
    relogio.avancar(1000);
  }
  const { id } = await conversaDoLead(pool);
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId: id, workerId: 'A', relogio });
  assert.ok(pego);
  const decisao = await controlarTurno(db, { turnId: pego.id, workerId: 'A' }, relogio, {
    modelos: MODELOS_DE_TESTE,
    ...opcoes,
  });
  // O turno que foi ao agente termina aqui, para o próximo poder começar.
  await pool.query(`UPDATE "Turns" SET status = 'ok' WHERE id = $1`, [pego.id]);
  return { decisao, conversa: await conversaDoLead(pool) };
}
const eventos = async (tipo: string) =>
  (await pool.query(`SELECT ator, dados FROM "Eventos" WHERE tipo = $1 ORDER BY "createdAt", id`, [tipo])).rows;
const COM_HUMANO = { acao: 'pular', motivo: 'com_humano' };
const SEM_MODELO = { acao: 'pular', motivo: 'sem_modelo' };

test('no primeiro turno, em qualquer mensagem dele: vincula, e o agente atende', async () => {
  const { decisao, conversa } = await turnoCom(['oi', 'quero saber do residencial teste', 'obrigada']);
  assert.equal(decisao.acao, 'agente');
  assert.equal(conversa.produtoAtivoId, produtoId);
  // A origem é a do anúncio, e este lead não veio de um.
  assert.equal(conversa.produtoOrigemId, null);
  assert.equal(conversa.dataPrimeiraPassagem, null);
  assert.deepEqual(await eventos('produto_citado'), [
    { ator: 'sistema', dados: { produtoId, nome: 'Residencial Teste' } },
  ]);
});

test('num turno posterior, sem ninguém da equipe ter respondido: vincula, e o agente assume', async () => {
  const primeiro = await turnoCom('oi');
  assert.deepEqual(primeiro.decisao, SEM_MODELO);
  assert.deepEqual((await turnoCom('tem alguém aí?')).decisao, COM_HUMANO);
  const { decisao, conversa } = await turnoCom('é sobre o Residencial Teste');
  assert.equal(decisao.acao, 'agente');
  assert.equal(conversa.status, 'ativa');
  assert.equal(conversa.produtoAtivoId, produtoId);
  // A passagem foi só por falta de produto: com ela desfeita, a conversa volta a poder ter retomada.
  assert.equal(conversa.dataPrimeiraPassagem, null);
  assert.deepEqual(await eventos('conversa_devolvida'), [{ ator: 'sistema', dados: { motivo: 'produto_citado' } }]);
});

test('com resposta da equipe, vincula e a conversa segue com ela', async () => {
  const { conversa: c } = await turnoCom('oi');
  await pool.query(
    `INSERT INTO "Mensagens" (id, "conversaId", direcao, origem, texto, status, "createdAt", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'saida', 'humano', 'Olá! Qual empreendimento?', 'pendente', $2, $2)`,
    [c.id, relogio.agora()],
  );
  const { decisao, conversa } = await turnoCom('Residencial Teste');
  assert.deepEqual(decisao, COM_HUMANO);
  assert.equal(conversa.status, 'com_humano');
  assert.equal(conversa.produtoAtivoId, produtoId);
  assert.ok(conversa.dataPrimeiraPassagem);
});

test('assumida por alguém da equipe, vincula e a conversa segue com ela', async () => {
  const { conversa: c } = await turnoCom('oi');
  relogio.avancar(1000);
  await pool.query(
    `INSERT INTO "Eventos" (id, tipo, entidade, "entidadeId", ator, "createdAt")
     VALUES (gen_random_uuid(), 'conversa_assumida', 'Conversas', $1, 'usuario', $2)`,
    [c.id, relogio.agora()],
  );
  const { decisao, conversa } = await turnoCom('Residencial Teste');
  assert.deepEqual(decisao, COM_HUMANO);
  assert.equal(conversa.produtoAtivoId, produtoId);
});

test('com a equipe por causa do agente pausado, a conversa não volta sozinha', async () => {
  await turnoCom('oi', { agentePausado: true });
  const { decisao, conversa } = await turnoCom('Residencial Teste');
  assert.deepEqual(decisao, COM_HUMANO);
  assert.equal(conversa.produtoAtivoId, produtoId);
});

test('com o agente pausado agora, vincula e fica com a equipe', async () => {
  await turnoCom('oi');
  const { decisao, conversa } = await turnoCom('Residencial Teste', { agentePausado: true });
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'agente_pausado' });
  assert.equal(conversa.status, 'com_humano');
  assert.equal(conversa.produtoAtivoId, produtoId);
});

test('o lead que já tem produto não muda de produto', async () => {
  const outro = await criarProduto('Vila Nova');
  await turnoCom('Residencial Teste');
  const { conversa } = await turnoCom('e o Vila Nova?');
  assert.equal(conversa.produtoAtivoId, produtoId);
  assert.notEqual(conversa.produtoAtivoId, outro);
  assert.equal((await eventos('produto_citado')).length, 1);
});

test('o lead de anúncio com produto não muda, mesmo com o produto do anúncio fora do ar', async () => {
  const pausado = await criarProduto('Vila Nova', 'pausado');
  await pool.query(
    `INSERT INTO "AnunciosMeta" (id, "sourceId", "produtoId", "updatedAt") VALUES (gen_random_uuid(), 'ad-1', $1, now())`,
    [pausado],
  );
  await receberTexto(db, relogio, 'oi', { referral: { sourceId: 'ad-1' } });
  const { conversa } = await turnoCom('Residencial Teste');
  assert.equal(conversa.produtoAtivoId, null);
});

test('dois produtos citados no turno, ou nenhum: segue sem produto, com a equipe', async () => {
  await criarProduto('Vila Nova');
  const dois = await turnoCom(['Residencial Teste', 'ou Vila Nova']);
  assert.deepEqual(dois.decisao, SEM_MODELO);
  assert.equal(dois.conversa.produtoAtivoId, null);
  const nenhum = await turnoCom('tanto faz');
  assert.equal(nenhum.conversa.produtoAtivoId, null);
  assert.deepEqual(await eventos('produto_citado'), []);
});

test('produto que não está ativo não é vinculado', async () => {
  await criarProduto('Vila Nova', 'pausado');
  const { decisao, conversa } = await turnoCom('quero o Vila Nova');
  assert.deepEqual(decisao, SEM_MODELO);
  assert.equal(conversa.produtoAtivoId, null);
});

test('produto sem modelo de atendimento é vinculado, e a conversa fica com a equipe', async () => {
  const semModelo = await criarProduto('Vila Nova');
  await turnoCom('oi');
  const { decisao, conversa } = await turnoCom('quero o Vila Nova');
  assert.deepEqual(decisao, COM_HUMANO);
  assert.equal(conversa.produtoAtivoId, semModelo);
  assert.equal(conversa.status, 'com_humano');
});

// ---------- O quiz vem antes ----------
const QUIZ = {
  codigo: 'quiz_teste',
  mensagens: [
    { resultado: 'pre_aprovado', inicio: 'Oi! Respondi o formulário do Residencial Teste.', fim: 'Quero visitar!' },
    {
      resultado: 'nao_aprovado',
      inicio: 'Oi! Respondi o formulário e não passei no Residencial Teste.',
      fim: 'Quero um especialista.',
      levaAoEspecialista: true,
    },
  ],
  respostas: [{ chave: 'moradia', anotacao: false, trechos: [{ texto: 'Moro de aluguel', valor: 'aluguel' }] }],
};
const comQuiz = () =>
  pool.query(`UPDATE "Produtos" SET formularios = $2 WHERE id = $1`, [produtoId, JSON.stringify([QUIZ])]);

test('a mensagem do quiz é tratada como quiz, mesmo citando o produto', async () => {
  await comQuiz();
  const { decisao, conversa } = await turnoCom(
    'Oi! Respondi o formulário do Residencial Teste. Moro de aluguel. Quero visitar!',
  );
  assert.equal(decisao.acao, 'agente');
  assert.equal(conversa.produtoAtivoId, produtoId);
  assert.equal((await eventos('formulario_reconhecido')).length, 1);
  assert.deepEqual(await eventos('produto_citado'), []);
});

test('o não aprovado do quiz vai para o especialista, mesmo citando o produto', async () => {
  await comQuiz();
  const { decisao, conversa } = await turnoCom(
    'Oi! Respondi o formulário e não passei no Residencial Teste. Moro de aluguel. Quero um especialista.',
  );
  assert.deepEqual(decisao, { acao: 'pular', motivo: 'formulario' });
  assert.equal(conversa.status, 'com_humano');
  assert.deepEqual(await eventos('produto_citado'), []);
});

test('o quiz que o lead editou segue para a equipe: o nome do produto nele não vincula', async () => {
  await comQuiz();
  const { decisao, conversa } = await turnoCom([
    'Oi! Respondi o formulário do Residencial Teste e quero visitar',
    'é o Residencial Teste mesmo',
  ]);
  assert.deepEqual(decisao, SEM_MODELO);
  assert.equal(conversa.produtoAtivoId, null);
  assert.equal((await eventos('formulario_desconhecido')).length, 1);
  assert.deepEqual(await eventos('produto_citado'), []);
});

test('a conversa que o quiz deixou com o especialista não volta quando o lead cita o produto', async () => {
  await comQuiz();
  await turnoCom(
    'Oi! Respondi o formulário e não passei no Residencial Teste. Moro de aluguel. Quero um especialista.',
  );
  const { decisao, conversa } = await turnoCom('quero o Residencial Teste');
  assert.deepEqual(decisao, COM_HUMANO);
  assert.equal(conversa.status, 'com_humano');
});
