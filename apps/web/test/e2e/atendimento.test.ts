// E2E da lista do CHAT: a rolagem fica ao abrir uma conversa, a equipe manda a conversa de volta
// para a Triagem, a marca de conversa real e o painel de qualificação do lead. Sobe o web de
// verdade, contra o banco de teste, e usa um navegador pela biblioteca do Playwright.
//
// Navegador: `npx playwright install chromium`, ou E2E_CANAL=chrome para usar o Chrome instalado.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { criarDb, criarPool, relogioDoSistema, semearAdmin, type Db, type Relogio } from '@thrust/domain';
import { recriarBanco, URL_TESTE } from '../../../../packages/domain/test/integration/banco.ts';
import { criarCanal, receberTexto } from '../../../../packages/domain/test/integration/conversa.ts';

const PORTA = Number(process.env.E2E_PORTA ?? 3111);
const BASE = `http://localhost:${PORTA}`;
const ADMIN = { email: 'equipe@thrust.test', nome: 'Júlia da Equipe', senha: 'senha-longa-da-equipe-e2e' };
/** Conversas suficientes para a lista rolar, numa tela de 800 px de altura. */
const TOTAL = 30;
const raizWeb = fileURLToPath(new URL('../..', import.meta.url));

let db: Db;
let servidor: ChildProcess;
let navegador: Browser;
let pagina: Page;
let produtoId: string;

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

/** O lead de número i, com o telefone e o nome dele. A mensagem mais antiga é a do último. */
const lead = (i: number) => ({ telefone: `55119${String(70000000 + i)}`, nome: `Lead ${String(i).padStart(2, '0')}` });

before(async () => {
  await recriarBanco();
  db = criarDb(criarPool(URL_TESTE, 5));
  ({ produtoId } = await criarCanal(db.pool));
  await semearAdmin(db, ADMIN, relogioDoSistema);

  // Uma mensagem por lead, cada uma um minuto mais antiga: o Lead 01 fica no topo da lista.
  for (let i = 1; i <= TOTAL; i++) {
    const relogio: Relogio = { agora: () => new Date(Date.now() - i * 60_000) };
    await receberTexto(db, relogio, `mensagem do lead ${i}`, lead(i));
  }
  await db.pool.query(`UPDATE "Turns" SET status = 'ok'`);
  // Todas viraram reais (A47): ficam na aba Conversas.
  await db.pool.query(`UPDATE "Conversas" SET "conversaReal" = true, "dataConversaReal" = now()`);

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

  // No modo dev a página compila no primeiro acesso: espera a rede parar antes de preencher.
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await pagina.getByLabel('E-mail').fill(ADMIN.email);
  await pagina.getByLabel('Senha').fill(ADMIN.senha);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/hoje`);
});

after(async () => {
  await navegador?.close();
  // O next dev abre processos filhos: o sinal vai para o grupo todo.
  if (servidor?.pid) process.kill(-servidor.pid, 'SIGTERM');
  await db?.fechar();
});

/** O grupo Triagem, no pé da lista. Começa fechado. */
const grupoTriagem = () => lista().getByRole('button', { name: /^Triagem/ });
const lista = () => pagina.getByRole('complementary', { name: 'Lista de conversas' });

test('abrir uma conversa no fim da lista não leva a lista de volta ao topo', async () => {
  await pagina.goto(`${BASE}/atendimento/conversas`, { waitUntil: 'networkidle' });
  const itens = lista().locator('li');
  await itens.last().getByText(lead(TOTAL).nome, { exact: true }).waitFor();
  assert.equal(await itens.count(), TOTAL);

  const rolagem = lista().getByRole('region', { name: 'Lista por grupo' });
  await rolagem.evaluate((ul) => (ul.scrollTop = ul.scrollHeight));
  const antes = await rolagem.evaluate((ul) => ul.scrollTop);
  assert.ok(antes > 0, 'a lista deveria rolar');

  await itens.last().getByRole('link').click();
  await pagina.waitForURL(/\/atendimento\/conversas\/[0-9a-f-]{36}$/);
  await pagina.getByRole('region', { name: 'Conversa' }).getByText(`mensagem do lead ${TOTAL}`).waitFor();
  assert.equal(await itens.last().getByRole('link').getAttribute('aria-current'), 'page');
  assert.equal(await rolagem.evaluate((ul) => ul.scrollTop), antes);

  // Trocar de conversa também não mexe na rolagem.
  await itens
    .nth(TOTAL - 2)
    .getByRole('link')
    .click();
  await pagina
    .getByRole('region', { name: 'Conversa' })
    .getByText(`mensagem do lead ${TOTAL - 1}`)
    .waitFor();
  assert.equal(await rolagem.evaluate((ul) => ul.scrollTop), antes);
});

test('o CHAT vai até o pé da janela, sem os cards de indicadores e sem a página rolar', async () => {
  await pagina.goto(`${BASE}/atendimento/conversas`, { waitUntil: 'networkidle' });
  await lista().waitFor();
  assert.equal(await pagina.getByLabel('Indicadores de hoje').count(), 0);
  try {
    for (const tamanho of [
      { width: 1280, height: 800 },
      { width: 1920, height: 1200 },
    ]) {
      await pagina.setViewportSize(tamanho);
      const rotulo = `${tamanho.width}x${tamanho.height}`;
      const caixa = await lista().boundingBox();
      assert.ok(caixa);
      const sobra = tamanho.height - (caixa.y + caixa.height);
      assert.ok(sobra >= 16 && sobra <= 48, `em ${rotulo}, sobram ${sobra} px abaixo do CHAT`);
      const rola = await pagina.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      );
      assert.equal(rola, 0, `em ${rotulo}, a página não deveria rolar`);
    }
  } finally {
    await pagina.setViewportSize({ width: 1280, height: 800 });
  }
});

test('a barra lateral mostra a marca só com a palavra, sem o ícone', async () => {
  const marca = pagina.getByRole('link', { name: 'Thrust — início' }).filter({ visible: true });
  assert.equal(await marca.innerText(), 'thrust');
  assert.equal(await marca.locator('img').count(), 0);
});

test('a lista diz a situação em texto, sem etiqueta, e o painel do lead diz com quem a conversa está', async () => {
  // O Lead 02 foi real um dia, mas o agente tirou a marca: continua em Conversas, sem ela.
  await db.pool.query(
    `UPDATE "Conversas" c SET "conversaReal" = false FROM "Leads" l WHERE l.id = c."leadId" AND l.telefone = $1`,
    [lead(2).telefone],
  );
  // O Lead 04 está com a equipe, e a última mensagem é dele.
  const passar = (status: string) =>
    db.pool.query(
      `UPDATE "Conversas" c SET status = $2::"StatusConversa" FROM "Leads" l WHERE l.id = c."leadId" AND l.telefone = $1`,
      [lead(4).telefone, status],
    );
  await passar('com_humano');
  try {
    await pagina.goto(`${BASE}/atendimento/conversas?lead=1`, { waitUntil: 'networkidle' });
    const item = (i: number) =>
      lista()
        .locator('li')
        .filter({ has: pagina.getByText(lead(i).nome, { exact: true }) });
    await item(4)
      .getByText(/^Espera resposta há \d+ min$/)
      .waitFor();
    await item(1).getByText('Com o agente', { exact: true }).waitFor();
    assert.equal(await lista().getByText('Real', { exact: true }).count(), 0);

    const painel = pagina.getByRole('complementary', { name: 'Qualificação do lead' });
    await item(1).getByRole('link').click();
    await painel.getByText('Com o agente', { exact: true }).waitFor();
    // Sem produto com modelo de atendimento, não há respostas a mostrar, e a marca de conversa real saiu.
    await painel.getByText('A conversa não tem produto com modelo de atendimento.').waitFor();
    assert.equal(await painel.getByText('Conversa real').count(), 0);
    await item(4).getByRole('link').click();
    await pagina.getByRole('region', { name: 'Conversa' }).getByText('mensagem do lead 4').waitFor();
    await painel.getByText('Com especialista', { exact: true }).waitFor();
  } finally {
    await passar('ativa');
  }
});

test('a equipe manda uma conversa de volta para a Triagem pelo menu do item (A49)', async () => {
  await pagina.goto(`${BASE}/atendimento/conversas`, { waitUntil: 'networkidle' });
  const itens = lista().locator('li');
  const item = itens.filter({ has: pagina.getByText(lead(1).nome, { exact: true }) });
  await item.waitFor();

  // O botão do menu só aparece com o mouse em cima do item.
  const menu = item.getByRole('button', { name: 'Ações da conversa' });
  assert.equal(await menu.evaluate((b) => getComputedStyle(b).opacity), '0');
  await item.hover();
  await pagina.waitForFunction((b) => getComputedStyle(b!).opacity === '1', await menu.elementHandle());
  await menu.click();
  await pagina.getByRole('menuitem', { name: 'Enviar para triagem' }).click();

  await pagina.getByText('A conversa foi para a Triagem.').waitFor();
  await item.waitFor({ state: 'detached' });
  assert.equal(await itens.count(), TOTAL - 1);
  const { rows } = await db.pool.query(
    `SELECT c."conversaReal", c."dataEnvioTriagem" FROM "Conversas" c JOIN "Leads" l ON l.id = c."leadId" WHERE l.telefone = $1`,
    [lead(1).telefone],
  );
  assert.equal(rows[0].conversaReal, false);
  assert.ok(rows[0].dataEnvioTriagem);

  // Vai para o grupo Triagem, na mesma lista, e lá o item não tem o menu.
  assert.equal(await grupoTriagem().getAttribute('aria-expanded'), 'false');
  await grupoTriagem().click();
  await item.waitFor();
  // A lista rola até o grupo aberto: sem isso, ele abriria abaixo do que se vê.
  const regiao = (await lista().getByRole('region', { name: 'Lista por grupo' }).boundingBox())!;
  await pagina.waitForTimeout(300);
  const doItem = (await item.boundingBox())!;
  assert.ok(doItem.y + doItem.height <= regiao.y + regiao.height, 'a Triagem deveria abrir à vista');
  assert.equal(await item.getByRole('button', { name: 'Ações da conversa' }).count(), 0);
  await grupoTriagem().click();
  await item.waitFor({ state: 'detached' });
});

test('os grupos continuam como a pessoa deixou ao trocar de aba, abrir conversa e recarregar', async () => {
  await pagina.goto(`${BASE}/atendimento/conversas`, { waitUntil: 'networkidle' });
  const abas = pagina.getByRole('navigation', { name: 'Atendimento' });
  const grupo = (nome: RegExp) => lista().getByRole('button', { name: nome });
  const parados = () =>
    lista()
      .getByRole('group', { name: 'Filtrar a triagem' })
      .getByRole('button', { name: /^Parados/ });
  const comoDeixou = async (quando: string) => {
    await grupo(/^Com o agente/).waitFor();
    await parados().waitFor();
    assert.equal(await grupo(/^Com a equipe/).getAttribute('aria-expanded'), 'true', quando);
    assert.equal(await grupo(/^Com o agente/).getAttribute('aria-expanded'), 'false', quando);
    assert.equal(await parados().getAttribute('aria-pressed'), 'true', quando);
  };
  await grupo(/^Triagem/).click();
  await parados().click();
  await grupo(/^Com o agente/).click();
  await comoDeixou('ao clicar');

  await abas.getByRole('link', { name: 'Visitas' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/visitas`);
  await abas.getByRole('link', { name: 'Conversas' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/conversas`);
  await comoDeixou('ao trocar de aba');

  await pagina.reload({ waitUntil: 'networkidle' });
  await comoDeixou('ao recarregar');

  // Volta ao começo, para os outros testes.
  await grupo(/^Com o agente/).click();
  await grupo(/^Triagem/).click();
});

test('clicar no nome do lead abre a qualificação dele à direita, e o X fecha', async () => {
  const { rows } = await db.pool.query(`SELECT l.id FROM "Leads" l WHERE l.telefone = $1`, [lead(3).telefone]);
  await db.pool.query(
    `INSERT INTO "Qualificacoes" (id, "leadId", "produtoId", status, "nivelIntencao", resumo, "updatedAt")
     VALUES (gen_random_uuid(), $1, $2, 'qualificado', 'alto', 'Quer sair do aluguel até março.', now())`,
    [rows[0].id, produtoId],
  );
  await db.pool.query(
    `INSERT INTO "DadosLead" (id, "leadId", regioes, renda, "updatedAt") VALUES (gen_random_uuid(), $1, '{Pinheiros}', 9000, now())`,
    [rows[0].id],
  );

  await pagina.goto(`${BASE}/atendimento/conversas`, { waitUntil: 'networkidle' });
  await lista()
    .locator('li')
    .filter({ has: pagina.getByText(lead(3).nome, { exact: true }) })
    .getByRole('link')
    .click();
  const conversa = pagina.getByRole('region', { name: 'Conversa' });
  await conversa.getByText('mensagem do lead 3').waitFor();

  await conversa.getByRole('button', { name: lead(3).nome }).click();
  const painel = pagina.getByRole('complementary', { name: 'Qualificação do lead' });
  await painel.getByText('Quer sair do aluguel até março.').waitFor();
  assert.match(await painel.innerText(), /Pinheiros/);
  // A etiqueta de qualificado, na situação: o CSS a escreve em maiúsculas.
  assert.match(await painel.innerText(), /Com o agente\s+Qualificado/i);
  assert.match(pagina.url(), /[?&]lead=1/);

  // Fica aberto quando a conversa é lida de novo.
  await pagina.waitForTimeout(3500);
  assert.equal(await painel.isVisible(), true);

  await painel.getByRole('button', { name: 'Fechar' }).click();
  await painel.waitFor({ state: 'detached' });
  assert.doesNotMatch(pagina.url(), /lead=1/);
});
