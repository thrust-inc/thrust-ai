// O lead do formulário pela cadeia inteira: a mensagem pronta chega, o Controle a reconhece e o
// agente roda com o que falta. O que se confere é o contexto que o modelo recebe.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../domain/test/integration/banco.ts';
import { criarCanal, receberTexto, conversaDoLead } from '../../../domain/test/integration/conversa.ts';
import {
  criarDb,
  relogioFixo,
  pegarTurnPendente,
  controlarTurno,
  lerModelosDeAtendimento,
  type TurnoEmCurso,
} from '@thrust/domain';
import { rodarAgente, modeloRoteirizado } from '../../src/index.ts';

const db = criarDb(novoPool());
const pool = novoPool();
const modelos = lerModelosDeAtendimento(new URL('../../../domain/test/unit/atendimento/modelos/', import.meta.url));
const FORMULARIO = {
  codigo: 'quiz_teste',
  mensagens: [
    { resultado: 'pre_aprovado', inicio: 'Oi! Respondi o formulário e fui pré-aprovado.', fim: 'Quero agendar!' },
  ],
  respostas: [
    { chave: 'moradia', anotacao: false, trechos: [{ texto: 'Moro de aluguel', valor: 'aluguel' }] },
    { chave: 'renda', anotacao: false, trechos: [{ texto: 'renda de até R$ 4.000', valor: 'ate_4000' }] },
  ],
};
let relogio: ReturnType<typeof relogioFixo>;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  const { produtoId } = await criarCanal(pool);
  await pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste', formularios = $2 WHERE id = $1`, [
    produtoId,
    JSON.stringify([FORMULARIO]),
  ]);
  relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const contextoDe = (pedido: { entrada: { tipo: string; texto?: string }[] }) => {
  const item = pedido.entrada.find((i) => i.tipo === 'mensagem' && i.texto?.startsWith('# Contexto do turno'));
  return JSON.parse(item!.texto!.replace('# Contexto do turno\n\n', ''));
};

test('o lead do formulário chega ao agente com as respostas registradas, a orientação e só o que falta', async () => {
  await receberTexto(
    db,
    relogio,
    'Oi! Respondi o formulário e fui pré-aprovado. Moro de aluguel, renda de até R$ 4.000. Quero agendar!',
  );
  const conversaId = (await conversaDoLead(pool)).id;
  relogio.avancar(5000);
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'A', relogio });
  assert.ok(pego);
  const turno: TurnoEmCurso = { turnId: pego.id, workerId: 'A' };
  assert.equal((await controlarTurno(db, turno, relogio, { modelos })).acao, 'agente');

  const modelo = modeloRoteirizado([
    [{ nome: 'registrarResposta', argumentos: { objetivo: 'nome', valor: 'Ana' } }],
    [{ nome: 'responder', argumentos: { texto: 'Prazer, Ana! Vamos ver um dia para a visita?' } }],
    [],
  ]);
  await rodarAgente({ db, modelo, relogio, modelos }, turno);
  const contexto = contextoDe(modelo.pedidos[0]!);
  assert.deepEqual(contexto.formulario, {
    resultado: 'pre_aprovado',
    orientacao: 'Resuma numa frase o que o formulário trouxe, para a pessoa corrigir.',
  });
  assert.equal(contexto.atendimento.objetivoDaVez.chave, 'nome');
  assert.deepEqual(
    contexto.atendimento.respondidos.map((r: { chave: string }) => r.chave),
    ['moradia', 'renda'],
  );
  // Dito o nome, o próximo objetivo é o que o formulário não respondeu.
  const registro = await pool.query(`SELECT result FROM "ToolCalls" WHERE tool = 'registrarResposta'`);
  assert.equal(registro.rows[0].result.atendimento.objetivoDaVez.chave, 'convite');
});
