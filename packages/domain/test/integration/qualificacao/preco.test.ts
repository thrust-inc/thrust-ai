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
  gravarDadosLead,
  consultarPrecoPlanta,
  rendaInformada,
  type DadosLeadInformados,
} from '../../../src/index.ts';
import { urlDoProduto } from '../../catalogo.ts';

// O preço de uma planta é dado em troca do que decide esse preço (A29): no Torre Bela Vista, a renda.
// O DOMAIN só o devolve quando tem essa informação, e devolve só o preço que vale para o lead. As
// outras perguntas da qualificação são o caminho do agente até a renda, e não condição do preço.
const db = criarDb(novoPool());
const pool = novoPool();
// Em dezembro de 2026 o salário mínimo é R$ 1.621: R$ 8.000 são 4,9 e R$ 20.000 são 12,3.
const relogio = relogioFixo(new Date('2026-12-01T12:00:00Z'));
const arquivo = (nome: string) => lerArquivoProduto(JSON.parse(readFileSync(urlDoProduto(nome), 'utf8')));
let tbv: string;
let mirante: string;
let leadId: string;

before(recriarBanco);
beforeEach(async () => {
  await limparTabelas(pool);
  tbv = (await importarProduto(db, arquivo('torre-bela-vista.json'), relogio)).produtoId;
  mirante = (await importarProduto(db, arquivo('ficticio-mirante-do-rio.json'), relogio)).produtoId;
  leadId = (
    await pool.query(
      `INSERT INTO "Leads" (id, telefone, "updatedAt") VALUES (gen_random_uuid(), '5511', now()) RETURNING id`,
    )
  ).rows[0].id;
});
after(async () => {
  await Promise.all([db.fechar(), pool.end()]);
});

const cliente = () => db.cliente(CTX_AGENTE);
const lead = (dados: DadosLeadInformados, produtoId = tbv) =>
  cliente().$transaction((t) => gravarDadosLead(t, { leadId, produtoId, dados }, relogio));
const preco = (planta: string, produtoId = tbv) =>
  consultarPrecoPlanta(cliente(), { produtoId, leadId, planta }, relogio);
const PERFIL: DadosLeadInformados = { finalidade: 'morar', formaPagamento: 'financiado' };
const NENHUM_VALOR = /321|400\.852|458|571|793/;

test('sem a renda do lead, não devolve o preço e diz que falta a renda', async () => {
  const r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.equal(r.planta, '2 dormitórios');
  assert.equal(r.opcoes, null);
  assert.deepEqual(r.falta, ['renda'], 'só o que decide o preço; objetivo e forma de pagamento não travam');
  assert.match(r.orientacao, /precisa de mais/i);
  assert.doesNotMatch(JSON.stringify(r), NENHUM_VALOR, 'nenhum preço de planta sai antes da troca');
  assert.doesNotMatch(JSON.stringify(r), /R2V|HMP|HIS-2|salários mínimos|mercado livre/, 'nem categoria');
});

test('objetivo e forma de pagamento não liberam o preço: sem a renda, ele continua guardado', async () => {
  await lead({ finalidade: 'morar', formaPagamento: 'a_vista' });
  const r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.equal(r.opcoes, null);
  assert.deepEqual(r.falta, ['renda']);
});

test('quem informa só a renda, logo de cara, recebe o preço', async () => {
  await lead(rendaInformada({ reais: 8000 }));
  const r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.deepEqual(r.falta, []);
  assert.equal(r.opcoes?.[0]?.precoAPartirDe, 'R$\u00a0571.992,00');
});

test('com a renda em reais, devolve por área o menor preço que vale para o lead', async () => {
  await lead({ ...PERFIL, ...rendaInformada({ reais: 8000 }) });
  const r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.deepEqual(r.falta, []);
  assert.deepEqual(r.opcoes, [
    { areaM2: '43', precoAPartirDe: 'R$ 571.992,00' },
    // A unidade existe, e o preço ainda não foi informado: o atendente do produto confirma.
    { areaM2: '45', precoAPartirDe: null, semResposta: true },
  ]);
  const texto = JSON.stringify(r);
  assert.doesNotMatch(texto, /793/, 'o preço da outra categoria não sai');
  assert.doesNotMatch(texto, /R2V|HMP|HIS-2|salários mínimos|mercado livre/, 'nem o rótulo nem o código da categoria');
});

test('renda acima dos tetos: só o preço das unidades sem teto, com a vaga', async () => {
  await lead({ ...PERFIL, ...rendaInformada({ reais: 20000 }) });
  const r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.deepEqual(r.opcoes, [{ areaM2: '43', precoAPartirDe: 'R$ 793.029,00', vagas: 1 }]);
  assert.doesNotMatch(JSON.stringify(r), /571/);
});

test('cada área traz o menor preço entre as categorias em que o lead se enquadra', async () => {
  await lead({ ...PERFIL, ...rendaInformada({ reais: 8000 }) });
  let r = await preco('Studio');
  assert.ok(r.ok);
  assert.deepEqual(r.opcoes, [
    { areaM2: '24', precoAPartirDe: 'R$ 321.929,00' },
    { areaM2: '30', precoAPartirDe: 'R$ 458.321,00' },
  ]);
  // R$ 12.000 são 7,4 salários mínimos: fora do teto de 6, dentro do de 10.
  await lead(rendaInformada({ reais: 12000 }));
  r = await preco('studio');
  assert.ok(r.ok);
  assert.deepEqual(r.opcoes, [
    { areaM2: '24', precoAPartirDe: 'R$ 400.852,00' },
    { areaM2: '30', precoAPartirDe: 'R$ 458.321,00' },
  ]);
});

test('a renda vale em salários mínimos ou como uma faixa do produto', async () => {
  await lead({ ...PERFIL, ...rendaInformada({ salariosMinimos: 12 }) });
  let r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.deepEqual(r.opcoes, [{ areaM2: '43', precoAPartirDe: 'R$ 793.029,00', vagas: 1 }]);

  await lead(rendaInformada({ faixa: { deSm: 6, ateSm: 10 } }));
  r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.equal(r.opcoes?.[0]?.precoAPartirDe, 'R$ 571.992,00');
});

test('a renda informada de um jeito apaga a informada do outro', () => {
  assert.deepEqual(rendaInformada({ reais: 8000 }), {
    renda: 8000,
    rendaMinSm: null,
    rendaMaxSm: null,
    rendaRecusada: false,
  });
  assert.deepEqual(rendaInformada({ salariosMinimos: 7 }), {
    renda: null,
    rendaMinSm: 7,
    rendaMaxSm: 7,
    rendaRecusada: false,
  });
  assert.deepEqual(rendaInformada({ faixa: { deSm: 10, ateSm: null } }), {
    renda: null,
    rendaMinSm: 10,
    rendaMaxSm: null,
    rendaRecusada: false,
  });
  assert.deepEqual(rendaInformada({ recusada: true }), {
    renda: null,
    rendaMinSm: null,
    rendaMaxSm: null,
    rendaRecusada: true,
  });
});

test('lead que preferiu não informar a renda não recebe o preço da planta', async () => {
  await lead({ ...PERFIL, ...rendaInformada({ recusada: true }) });
  const r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.equal(r.opcoes, null);
  assert.deepEqual(r.falta, []);
  assert.equal(r.rendaRecusada, true);
  assert.match(r.orientacao, /não consegue informar/i);
  assert.doesNotMatch(JSON.stringify(r), NENHUM_VALOR);
});

test('o uso pretendido entra: locação por temporada só nas unidades que a permitem', async () => {
  await lead({ ...PERFIL, usoPretendido: 'locacao_temporada', ...rendaInformada({ reais: 8000 }) });
  const r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.deepEqual(r.opcoes, [{ areaM2: '43', precoAPartirDe: 'R$ 793.029,00', vagas: 1 }]);
});

test('planta que não existe para o lead: sem opção, e sem dizer por quê', async () => {
  await lead({ ...PERFIL, ...rendaInformada({ reais: 20000 }) });
  const r = await preco('1 dormitório');
  assert.ok(r.ok);
  assert.deepEqual(r.opcoes, []);
  assert.match(r.orientacao, /outras plantas/i);
  assert.doesNotMatch(JSON.stringify(r), /571|renda|salários|categoria/i);
});

test('planta desconhecida devolve as plantas do produto', async () => {
  const r = await preco('cobertura');
  assert.ok(!r.ok);
  assert.equal(r.codigo, 'parametro_invalido');
  assert.match(r.orientacao, /Studio, 1 dormitório, 2 dormitórios/);
});

test('regra geral, sem teto de renda e sem regra do produto: uma informação do lead em troca do preço', async () => {
  let r = await preco('Studio', mirante);
  assert.ok(r.ok);
  assert.equal(r.opcoes, null, 'sem saber nada do lead, o preço da planta não sai');
  assert.deepEqual(r.falta, ['uma informação sobre a compra']);
  assert.match(r.orientacao, /precisa de mais/i);

  // Qualquer informação de qualificação vale: aqui, com quem ele compra.
  await lead({ quemDecideJunto: 'a esposa' }, mirante);
  r = await preco('Studio', mirante);
  assert.ok(r.ok);
  assert.deepEqual(r.falta, []);
  assert.ok(Array.isArray(r.opcoes));
});

test('a recusa da renda não conta como informação dada em troca', async () => {
  await lead(rendaInformada({ recusada: true }), mirante);
  const r = await preco('Studio', mirante);
  assert.ok(r.ok);
  assert.equal(r.opcoes, null);
});

test('o produto pode dizer o que exige antes do preço da planta, no lugar da regra geral', async () => {
  const a = arquivo('ficticio-mirante-do-rio.json');
  a.produto.precoPlantaExige = ['formaPagamento'];
  await importarProduto(db, a, relogio);
  await lead({ finalidade: 'investir' }, mirante);
  let r = await preco('Studio', mirante);
  assert.ok(r.ok);
  assert.equal(r.opcoes, null, 'outra informação não substitui a que o produto pede');
  assert.deepEqual(r.falta, ['formaPagamento']);

  await lead({ formaPagamento: 'a_vista' }, mirante);
  r = await preco('Studio', mirante);
  assert.ok(r.ok);
  assert.ok(Array.isArray(r.opcoes));
});

test('com teto de renda, a renda é exigida além do que o produto declara, e fica por último', async () => {
  const a = arquivo('torre-bela-vista.json');
  a.produto.precoPlantaExige = ['formaPagamento'];
  await importarProduto(db, a, relogio);
  let r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.deepEqual(r.falta, ['formaPagamento', 'renda']);
  await lead(rendaInformada({ reais: 8000 }));
  r = await preco('2 dormitórios');
  assert.ok(r.ok);
  assert.deepEqual(r.falta, ['formaPagamento']);
});
