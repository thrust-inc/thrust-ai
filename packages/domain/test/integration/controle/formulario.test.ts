// O lead que chega pela mensagem pronta de um formulário (etapa 5 dos modelos de atendimento). Ele
// vem pelo link do WhatsApp, sem anúncio: é a mensagem que diz de qual produto é a conversa.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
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
  assert.deepEqual(contexto.atendimento.pendentes, ['nome', 'convite']);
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
