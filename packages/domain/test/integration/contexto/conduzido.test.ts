import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recriarBanco, limparTabelas, novoPool } from '../banco.ts';
import {
  criarDb,
  relogioFixo,
  CTX_AGENTE,
  lerArquivoProduto,
  importarProduto,
  lerModelosDeAtendimento,
  registrarRespostaDoLead,
  montarContextoConduzido,
  consultarProduto,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Terça-feira, 01/12/2026, 2h10 UTC: ainda segunda-feira, 22h10, em Manaus, o fuso do produto.
const AGORA = new Date('2026-12-01T02:10:00Z');
const relogio = relogioFixo(AGORA);
const modelo = lerModelosDeAtendimento(new URL('../../unit/atendimento/modelos/', import.meta.url)).get('teste')!;
let produtoId: string;
let leadId: string;
let conversaId: string;
const um = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows[0];

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  const carga = lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto('ficticio-mirante-do-rio.json'), 'utf8')));
  carga.produto.modeloAtendimento = 'teste';
  produtoId = (await importarProduto(db, carga, relogio)).produtoId;
  const wa = await um(
    `INSERT INTO "WaAccounts" (id, "wabaId", "phoneNumberId", "updatedAt") VALUES (gen_random_uuid(), 'w', 'p', now()) RETURNING id`,
  );
  leadId = (
    await um(
      `INSERT INTO "Leads" (id, telefone, "nomePerfil", "updatedAt") VALUES (gen_random_uuid(), '5511', 'Loja da Ana', now()) RETURNING id`,
    )
  ).id;
  conversaId = (
    await um(
      `INSERT INTO "Conversas" (id, "leadId", "waAccountId", "produtoAtivoId", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, now()) RETURNING id`,
      [leadId, wa.id, produtoId],
    )
  ).id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const contexto = (turn?: Parameters<typeof montarContextoConduzido>[4]) =>
  montarContextoConduzido(db.cliente(CTX_AGENTE), { conversaId, produtoId }, modelo, AGORA, turn);
const responder = (chave: string, valor: string) =>
  db
    .cliente(CTX_AGENTE)
    .$transaction((tx) =>
      registrarRespostaDoLead(tx, { conversaId, leadId, produtoId, chave, valor }, modelo, relogio),
    );

test('o contexto conduzido traz o objetivo da vez, o produto e a data, sem persona nem qualificação', async () => {
  const { contexto: c, ferramentas, leadId: lead, produtoAtivoId } = await contexto();
  assert.deepEqual(c.agora, { data: '2026-11-30', hora: '22:10', diaSemana: 'segunda-feira', fuso: 'America/Manaus' });
  assert.deepEqual(c.motivoDoTurno, { tipo: 'mensagem_lead' });
  assert.equal(c.atendimento.objetivoDaVez?.chave, 'nome');
  assert.equal(c.atendimento.depois?.chave, 'moradia');
  assert.deepEqual(c.lead, { nome: null });
  assert.equal(c.produtoAtivo.nome, 'Mirante do Rio');
  assert.ok(c.produtoAtivo.temas.length > 0);
  for (const campo of ['personas', 'personaDoLead', 'personaDoAnuncio', 'qualificacoes', 'triagem', 'perfil']) {
    assert.ok(!(campo in c), campo);
  }
  assert.deepEqual(ferramentas, ['responder', 'transferirParaHumano', 'registrarResposta']);
  assert.equal(lead, leadId);
  assert.equal(produtoAtivoId, produtoId);
});

test('o contexto acompanha as respostas: nome do lead, objetivo seguinte e ferramentas liberadas', async () => {
  await responder('nome', 'Ana');
  const { contexto: c, ferramentas } = await contexto();
  assert.deepEqual(c.lead, { nome: 'Ana' });
  assert.equal(c.atendimento.objetivoDaVez?.chave, 'moradia');
  assert.deepEqual(c.atendimento.respondidos, [{ chave: 'nome', resposta: 'Ana' }]);
  assert.deepEqual(ferramentas, ['responder', 'consultarProduto', 'transferirParaHumano', 'registrarResposta']);
});

test('com passagem devida, o contexto diz o motivo e só sobra a ferramenta de passar', async () => {
  await responder('nome', 'Ana');
  await responder('moradia', 'propria');
  const { contexto: c, ferramentas } = await contexto();
  assert.equal(c.atendimento.objetivoDaVez, null);
  assert.deepEqual(c.atendimento.passagem, {
    motivo: 'imovel_proprio',
    fala: 'Isso pode mudar as regras no seu caso.',
  });
  assert.deepEqual(ferramentas, ['transferirParaHumano']);
});

test('o motivo do turno vem do gatilho: no nudge, é a Thrust que inicia', async () => {
  const { contexto: c } = await contexto({ trigger: 'nudge', visitaId: null });
  assert.deepEqual(c.motivoDoTurno, { tipo: 'nudge' });
});

test('as dúvidas frequentes do produto marcadas para o convite vêm no contexto, e a consulta traz o que não dizer', async () => {
  await pool.query(
    `INSERT INTO "NotasProduto" (id, "produtoId", tipo, tema, titulo, texto, exposicao, "rotuloBotao", "oferecerNoConvite", "naoDizer", "quandoOferecer", "updatedAt")
     VALUES (gen_random_uuid(), $1, 'objecao', 'fgts', 'fgts', 'O FGTS pode entrar na entrada.', 'reativo', 'Usar o FGTS', true, 'Quanto o FGTS cobre', 'Quem tem carteira assinada', now())`,
    [produtoId],
  );
  const { contexto: c } = await contexto();
  assert.deepEqual(c.duvidasFrequentes, [
    { rotulo: 'Usar o FGTS', tema: 'fgts', quandoOferecer: 'Quem tem carteira assinada' },
  ]);
  const r = await consultarProduto(db.cliente(CTX_AGENTE), { produtoId, tema: 'fgts' });
  assert.ok(r.ok && r.tipo === 'tema');
  assert.equal(r.itens[0]!.naoDizer, 'Quanto o FGTS cobre');
});
