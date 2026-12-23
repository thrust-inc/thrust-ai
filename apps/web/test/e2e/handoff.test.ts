// E2E do handoff, o caminho feliz da etapa 5: o lead pede uma pessoa, a conversa sobe para o
// topo do CHAT, a equipe responde e devolve ao agente. Sobe o web de verdade, contra o banco
// de teste, e usa um navegador pela biblioteca do Playwright.
//
// O agente não roda aqui: o handoff é feito pela mesma função do DOMAIN que a tool do agente
// chama. O envio ao WhatsApp também não: a resposta da equipe fica na fila da SAÍDA.
//
// Navegador: `npx playwright install chromium`, ou E2E_CANAL=chrome para usar o Chrome instalado.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import {
  criarDb,
  criarPool,
  CTX_SISTEMA,
  notificarEquipe,
  pegarTurnPendente,
  relogioDoSistema,
  semearAdmin,
  transferirParaHumano,
  type Db,
  type Relogio,
} from '@thrust/domain';
import { recriarBanco, URL_TESTE } from '../../../../packages/domain/test/integration/banco.ts';
import { criarCanal, conversaDoLead, receberTexto } from '../../../../packages/domain/test/integration/conversa.ts';

const PORTA = Number(process.env.E2E_PORTA ?? 3111);
const BASE = `http://localhost:${PORTA}`;
const ADMIN = { email: 'equipe@thrust.test', nome: 'Júlia da Equipe', senha: 'senha-longa-da-equipe-e2e' };
const TELEFONE_OUTRO = '5511977776666';
const RESPOSTA = 'Oi, Marina! Aqui é a Júlia, da equipe. Vamos resolver isso agora.';
const AVISO_DA_PASSAGEM = 'Vou chamar alguém da equipe para continuar com você por aqui.';
const raizWeb = fileURLToPath(new URL('../..', import.meta.url));

let db: Db;
let servidor: ChildProcess;
let navegador: Browser;
let pagina: Page;
let adminId: string;
let conversaId: string;

/** O debounce da ENTRADA segura o turno por alguns segundos: para pegá-lo, o relógio anda à frente. */
const daquiAPouco: Relogio = { agora: () => new Date(Date.now() + 10_000) };

/** O runner do node:test marca o processo com NODE_TEST_CONTEXT; o Next não pode herdar a marca. */
function ambienteSemRunner(): NodeJS.ProcessEnv {
  const { NODE_TEST_CONTEXT: _runner, ...resto } = process.env;
  return resto;
}

async function esperarServidor(): Promise<void> {
  const limite = Date.now() + 120_000;
  while (Date.now() < limite) {
    const r = await fetch(`${BASE}/api/health`).catch(() => null);
    if (r?.ok) return;
    await new Promise((ok) => setTimeout(ok, 500));
  }
  throw new Error(`o web não respondeu em ${BASE}/api/health`);
}

before(async () => {
  await recriarBanco();
  db = criarDb(criarPool(URL_TESTE, 5));
  await criarCanal(db.pool);
  adminId = (await semearAdmin(db, ADMIN, relogioDoSistema)).userId;

  // A conversa que vai para a equipe e outra em que o lead só escreveu uma vez: sem virar real, ela
  // fica na Triagem (A48).
  await receberTexto(db, relogioDoSistema, 'quero falar com uma pessoa, isso está demorando demais');
  conversaId = (await conversaDoLead(db.pool)).id;
  await receberTexto(db, relogioDoSistema, 'qual o valor do condomínio?', { telefone: TELEFONE_OUTRO, nome: 'Paulo' });

  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'e2e', relogio: daquiAPouco });
  assert.ok(pego, 'o turno da mensagem do lead deveria estar pendente');
  const r = await transferirParaHumano(
    db,
    { turnId: pego.id, workerId: 'e2e' },
    { motivo: 'reclamacao', mensagem: AVISO_DA_PASSAGEM, modelo: { motivos: ['reclamacao'], devida: null } },
    daquiAPouco,
  );
  assert.ok(r.ok);
  await db.pool.query(`UPDATE "Turns" SET status = 'ok', "lockedUntil" = NULL WHERE id = $1`, [pego.id]);

  servidor = spawn('npx', ['next', 'dev', '--port', String(PORTA)], {
    cwd: raizWeb,
    detached: true,
    stdio: 'ignore',
    env: {
      ...ambienteSemRunner(),
      DATABASE_URL: URL_TESTE,
      BETTER_AUTH_URL: BASE,
      BETTER_AUTH_SECRET: 'segredo-do-e2e-com-mais-de-32-caracteres',
      SIMULADOR_ATIVO: 'false',
    },
  });
  await esperarServidor();

  navegador = await chromium.launch(process.env.E2E_CANAL ? { channel: process.env.E2E_CANAL } : {});
  pagina = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  pagina.setDefaultTimeout(30_000);
});

after(async () => {
  await navegador?.close();
  // O next dev abre processos filhos: o sinal vai para o grupo todo.
  if (servidor?.pid) process.kill(-servidor.pid, 'SIGTERM');
  await db?.fechar();
});

test('o handoff aparece no CHAT, a equipe responde e devolve ao agente', async () => {
  // No modo dev a página compila no primeiro acesso: espera a rede parar antes de preencher.
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await pagina.getByLabel('E-mail').fill(ADMIN.email);
  await pagina.getByLabel('Senha').fill(ADMIN.senha);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  // O painel abre na fila do dia, com a conversa que o agente passou.
  await pagina.waitForURL(`${BASE}/atendimento/hoje`);
  const fila = pagina.getByRole('region', { name: 'Quem precisa da equipe' });
  await fila.getByRole('heading', { name: 'Responder Marina' }).waitFor();
  assert.match(await fila.innerText(), /Reclamou do atendimento\./);
  assert.equal(await fila.locator('li').count(), 1);
  await pagina.goto(`${BASE}/atendimento/conversas`, { waitUntil: 'networkidle' });

  // No topo, a conversa que espera a equipe, com o aviso que ninguém abriu.
  const itens = pagina.getByRole('complementary', { name: 'Lista de conversas' }).locator('li');
  await itens.first().getByText('Marina').waitFor();
  assert.equal(await itens.count(), 1);
  assert.match(await itens.nth(0).innerText(), /Marina[\s\S]*Com a equipe/i);
  await itens.nth(0).getByLabel('1 aviso não visto').waitFor();
  const naNavegacao = pagina.getByRole('navigation', { name: 'Atendimento' }).getByLabel('1 aviso não visto');
  await naNavegacao.waitFor();

  // Abrir a conversa marca o aviso como visto, por quem abriu.
  await itens.nth(0).getByRole('link').click();
  await pagina.waitForURL(`${BASE}/atendimento/conversas/${conversaId}`);
  const conversa = pagina.getByRole('region', { name: 'Conversa' });
  await conversa.getByText('quero falar com uma pessoa, isso está demorando demais').waitFor();
  // O aviso que o agente mandou ao lead na passagem (A39) aparece na conversa.
  await conversa.getByText(AVISO_DA_PASSAGEM).waitFor();
  await naNavegacao.waitFor({ state: 'detached' });
  const aviso = (await db.pool.query(`SELECT "vistaEm", "vistaPor" FROM "Notificacoes"`)).rows[0];
  assert.ok(aviso.vistaEm);
  assert.equal(aviso.vistaPor, adminId);

  // A equipe responde.
  await conversa.getByLabel('Resposta ao lead').fill(RESPOSTA);
  await conversa.getByRole('button', { name: 'Enviar' }).click();
  // A bolha, e não o campo de texto, que guarda o mesmo texto até o envio terminar.
  await conversa.locator('p', { hasText: RESPOSTA }).waitFor();
  const saida = (
    await db.pool.query(
      `SELECT origem, texto, status FROM "Mensagens" WHERE "conversaId" = $1 AND direcao = 'saida' ORDER BY origem`,
      [conversaId],
    )
  ).rows;
  assert.deepEqual(saida, [
    { origem: 'agente', texto: AVISO_DA_PASSAGEM, status: 'pendente' },
    { origem: 'humano', texto: RESPOSTA, status: 'pendente' },
  ]);

  // E devolve ao agente: o campo de resposta sai, e a conversa continua na aba (A48).
  await conversa.getByRole('button', { name: /Devolver/ }).click();
  await conversa.getByRole('button', { name: 'Assumir' }).waitFor();
  await conversa.getByText('O agente está respondendo esta conversa').waitFor();
  assert.equal((await conversaDoLead(db.pool)).status, 'ativa');
  await itens.first().getByText('Com o agente').waitFor();
  const eventos = (
    await db.pool.query(
      `SELECT tipo, "userId" FROM "Eventos" WHERE entidade = 'Conversas' AND ator = 'usuario' ORDER BY "createdAt", id`,
    )
  ).rows;
  assert.deepEqual(eventos, [
    { tipo: 'resposta_humana', userId: adminId },
    { tipo: 'conversa_devolvida', userId: adminId },
  ]);
});

test('o lead marcado para indicação aparece na aba Leads, e abrir a conversa marca o aviso como visto (A37)', async () => {
  // O Paulo chegou sem anúncio de produto, e a busca do agente não achou o que indicar: o DOMAIN
  // grava o aviso pela mesma função que a busca chama.
  const paulo = await conversaDoLead(db.pool, TELEFONE_OUTRO);
  await db.cliente(CTX_SISTEMA).$transaction((tx) =>
    // A marcação que a busca do agente gravava: a busca saiu, e o painel ainda mostra as que existem.
    notificarEquipe(
      tx,
      { conversaId: paulo.id, tipo: 'indicacao_pendente', payload: { motivo: 'sem_produto' } },
      relogioDoSistema,
    ),
  );

  await pagina.goto(`${BASE}/atendimento/leads`, { waitUntil: 'networkidle' });
  const abaLeads = pagina.getByRole('navigation', { name: 'Atendimento' }).getByRole('link', { name: /Leads/ });
  await abaLeads.getByLabel('1 aviso não visto').waitFor();
  const linha = pagina.getByRole('region', { name: 'Leads' }).getByRole('row', { name: /Paulo/ });
  assert.match(await linha.innerText(), /Para indicar[\s\S]*Nenhum produto serviu/);
  // A Marina foi passada por reclamação: o motivo fica na linha dela, e o filtro mostra quem está com a equipe.
  const leads = pagina.getByRole('region', { name: 'Leads' });
  assert.match(await leads.getByRole('row', { name: /Marina/ }).innerText(), /Reclamou do atendimento/);
  const comEquipe = (await conversaDoLead(db.pool)).status === 'com_humano';
  await leads.getByRole('button', { name: /^Com especialista/ }).click();
  assert.equal(await leads.getByRole('row', { name: /Marina/ }).count(), comEquipe ? 1 : 0);
  assert.equal(await leads.getByRole('row', { name: /Paulo/ }).count(), 0);
  await leads.getByRole('button', { name: /^Todos/ }).click();

  await linha.getByRole('button', { name: 'Paulo' }).click();
  const painel = pagina.getByRole('complementary', { name: 'Qualificação do lead' });
  await painel.getByRole('link', { name: 'Abrir conversa' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/conversas/${paulo.id}`);
  await pagina.getByRole('region', { name: 'Conversa' }).getByText('qual o valor do condomínio?').waitFor();
  await abaLeads.getByLabel('1 aviso não visto').waitFor({ state: 'detached' });
  const aviso = (
    await db.pool.query(`SELECT "vistaEm", "vistaPor" FROM "Notificacoes" WHERE tipo = 'indicacao_pendente'`)
  ).rows[0];
  assert.ok(aviso.vistaEm);
  assert.equal(aviso.vistaPor, adminId);
  // A conversa continua com o agente: marcar para indicação não é handoff.
  assert.equal(paulo.status, 'ativa');
});

test('a conversa que não virou real fica no grupo Triagem, e assumir a leva para Com a equipe (A48)', async () => {
  const paulo = await conversaDoLead(db.pool, TELEFONE_OUTRO);
  await pagina.goto(`${BASE}/atendimento/conversas`, { waitUntil: 'networkidle' });
  const abas = pagina.getByRole('navigation', { name: 'Atendimento' });
  assert.deepEqual(
    (await abas.getByRole('link').allInnerTexts()).map((t) => t.split('\n')[0]),
    // O admin da plataforma gere o atendimento, então vê também a aba Modelos.
    ['Hoje', 'Conversas', 'Visitas', 'Leads', 'Modelos'],
  );
  const lista = pagina.getByRole('complementary', { name: 'Lista de conversas' });
  const grupo = (nome: RegExp) => lista.getByRole('button', { name: nome });
  const item = lista.locator('li').filter({ hasText: 'Paulo' });
  // Fechada, a Triagem mostra só quantas são.
  await grupo(/^Triagem 1/).waitFor();
  assert.equal(await item.count(), 0);
  await grupo(/^Triagem/).click();
  await item.getByRole('link').click();
  await pagina.waitForURL(`${BASE}/atendimento/conversas/${paulo.id}`);

  const conversa = pagina.getByRole('region', { name: 'Conversa' });
  await conversa.getByText('qual o valor do condomínio?').waitFor();
  await grupo(/^Com a equipe 0/).waitFor();
  await conversa.getByRole('button', { name: 'Assumir' }).click();
  await conversa.getByLabel('Resposta ao lead').waitFor();
  await grupo(/^Com a equipe 1/).waitFor();
  await grupo(/^Triagem 0/).waitFor();
  await lista.getByText('Nenhuma conversa na triagem.').waitFor();
  assert.equal(await item.count(), 1);
});

test('a Triagem separa quem está em andamento de quem parou, pela última mensagem do lead', async () => {
  const telefone = '5511966665555';
  await receberTexto(db, relogioDoSistema, 'sei lá', { telefone, nome: 'Rita' });
  const { id } = await conversaDoLead(db.pool, telefone);
  await db.pool.query(`UPDATE "Turns" SET status = 'ok' WHERE "conversaId" = $1`, [id]);

  // O endereço da antiga aba leva ao grupo aberto.
  await pagina.goto(`${BASE}/atendimento/triagem`, { waitUntil: 'networkidle' });
  await pagina.waitForURL(`${BASE}/atendimento/conversas`);
  const lista = pagina.getByRole('complementary', { name: 'Lista de conversas' });
  const filtros = lista.getByRole('group', { name: 'Filtrar a triagem' });
  const rita = lista.locator('li').filter({ hasText: 'Rita' });
  await filtros.getByRole('button', { name: /^Em andamento/ }).click();
  await rita.getByText('Sem resposta ainda').waitFor();
  await filtros.getByRole('button', { name: /^Parados/ }).click();
  await lista.getByText('Nenhuma conversa neste filtro.').waitFor();

  // Dois dias sem escrever, e com uma resposta registrada: parou.
  await db.pool.query(`UPDATE "Conversas" SET "dataUltimaEntrada" = now() - interval '2 days' WHERE id = $1`, [id]);
  await db.pool.query(
    `INSERT INTO "RespostasObjetivo" (id, "conversaId", chave, valor, "updatedAt") VALUES (gen_random_uuid(), $1, 'nome', 'Rita', now())`,
    [id],
  );
  await rita.getByText('1 resposta · parou').waitFor();
  await rita.getByRole('link').click();
  await pagina.waitForURL(`${BASE}/atendimento/conversas/${id}`);
  const conversa = pagina.getByRole('region', { name: 'Conversa' });
  await conversa.getByRole('button', { name: 'Assumir' }).waitFor();
  assert.equal(await conversa.getByRole('button', { name: /Liberar/ }).count(), 0);
});

test('a visita que passou aparece em Hoje, e a equipe diz como foi na aba Visitas', async () => {
  const marina = await conversaDoLead(db.pool);
  const produto = (await db.pool.query(`SELECT id FROM "Produtos" LIMIT 1`)).rows[0];
  const visitaId = (
    await db.pool.query(
      `INSERT INTO "Visitas" (id, "leadId", "produtoId", "conversaId", "dataHora", "updatedAt")
       VALUES (gen_random_uuid(), $1, $2, $3, now() - interval '20 hours', now()) RETURNING id`,
      [marina.leadId, produto.id, marina.id],
    )
  ).rows[0].id;

  await pagina.goto(`${BASE}/atendimento/hoje`, { waitUntil: 'networkidle' });
  const fila = pagina.getByRole('region', { name: 'Quem precisa da equipe' });
  // Os números do dia: a Marina foi passada pelo agente. O Paulo, que a equipe assumiu, não conta.
  const numeros = pagina.getByRole('region', { name: 'Números de hoje' });
  assert.match(await numeros.innerText(), /Passados ao especialista\s+1/);
  assert.match(await numeros.innerText(), /Qualificados\s+0/);
  await fila.getByRole('link', { name: 'Registrar: Dizer como foi a visita de Marina' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/visitas`);

  const falta = pagina.getByRole('region', { name: 'Falta dizer como foi' });
  await falta.getByRole('button', { name: 'Aconteceu' }).click();
  await falta.getByRole('button', { name: 'Com dúvida' }).click();
  await falta.getByRole('button', { name: 'Registrar' }).click();
  await falta.waitFor({ state: 'detached' });
  await pagina.getByRole('region', { name: 'Anteriores' }).getByText('Aconteceu').waitFor();
  const { rows } = await db.pool.query(
    `SELECT v.status, r.origem, r.impressao, r."relatadoPor" FROM "Visitas" v JOIN "ResultadosVisita" r ON r."visitaId" = v.id WHERE v.id = $1`,
    [visitaId],
  );
  assert.deepEqual(rows, [{ status: 'realizada', origem: 'equipe', impressao: 'duvida', relatadoPor: adminId }]);
});
