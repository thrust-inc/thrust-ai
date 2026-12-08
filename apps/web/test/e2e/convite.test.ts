// E2E do convite: a Thrust cria uma empresa e convida o administrador dela; o link do e-mail
// abre a página de concluir cadastro; a pessoa cria a senha, entra e convida outra. Sobe o web
// de verdade, contra o banco de teste, e usa um navegador pela biblioteca do Playwright.
//
// O worker não roda aqui: o envio é feito pela mesma função do DOMAIN que a task chama, com um
// e-mail em memória no lugar do Resend.
//
// Navegador: `npx playwright install chromium`, ou E2E_CANAL=chrome para usar o Chrome instalado.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import {
  criarDb,
  criarPool,
  enviarConvite,
  relogioDoSistema,
  semearAdmin,
  type Db,
  type EmailSaida,
  type MensagemEmail,
} from '@thrust/domain';
import { recriarBanco, URL_TESTE } from '../../../../packages/domain/test/integration/banco.ts';

const PORTA = Number(process.env.E2E_PORTA ?? 3111);
const BASE = `http://localhost:${PORTA}`;
const ADMIN = { email: 'equipe@thrust.test', nome: 'Júlia da Equipe', senha: 'senha-longa-da-equipe-e2e' };
const DONA = { email: 'dona@alfa.test', nome: 'Dona Alfa', senha: 'senha-da-dona-alfa-e2e' };
const raizWeb = fileURLToPath(new URL('../..', import.meta.url));

let db: Db;
let servidor: ChildProcess;
let navegador: Browser;
let contexto: BrowserContext;
let pagina: Page;
let tenantThrust: string;
let linkDoConvite: string;

const enviados: MensagemEmail[] = [];
const emailEmMemoria: EmailSaida = {
  async enviar(mensagem) {
    enviados.push(mensagem);
    return { status: 'enviada', id: `e2e.${enviados.length}` };
  },
};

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

async function entrar(pessoa: { email: string; senha: string }) {
  await pagina.getByLabel('E-mail').fill(pessoa.email);
  await pagina.getByLabel('Senha').fill(pessoa.senha);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/conversas`);
}

/** Envia o convite pendente como o worker enviaria e devolve o link que chegou no e-mail. */
async function linkDoEmail(email: string): Promise<string> {
  const { rows } = await db.pool.query(`SELECT id FROM "Convites" WHERE email = $1 AND status = 'pendente'`, [email]);
  assert.equal(rows.length, 1, `convite pendente de ${email}`);
  const r = await enviarConvite(db, rows[0].id, { email: emailEmMemoria, urlPainel: BASE, relogio: relogioDoSistema });
  assert.deepEqual(r, { resultado: 'enviado' });
  const link = enviados.at(-1)!.texto.match(/http:\/\/localhost:\d+\/convite#[A-Za-z0-9_-]{43}/)?.[0];
  assert.ok(link, 'link no e-mail');
  return link;
}

const postarConvite = (rota: string, corpo: unknown, origem = BASE) =>
  fetch(`${BASE}/api/convite/${rota}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: origem },
    body: JSON.stringify(corpo),
  });

before(async () => {
  await recriarBanco();
  db = criarDb(criarPool(URL_TESTE, 5));
  tenantThrust = (await semearAdmin(db, ADMIN, relogioDoSistema)).tenantId;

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
  contexto = await navegador.newContext({ viewport: { width: 1280, height: 800 } });
  pagina = await contexto.newPage();
  pagina.setDefaultTimeout(30_000);
});

/** Espera o web parar de responder: o próximo teste sobe outro servidor na mesma pasta. */
async function esperarServidorParar(): Promise<void> {
  const limite = Date.now() + 30_000;
  let semResposta = 0;
  while (Date.now() < limite && semResposta < 3) {
    const r = await fetch(`${BASE}/api/health`).catch(() => null);
    semResposta = r ? 0 : semResposta + 1;
    await new Promise((ok) => setTimeout(ok, 500));
  }
}

after(async () => {
  await navegador?.close();
  if (servidor?.pid) {
    const saiu = new Promise((ok) => servidor.once('exit', ok));
    // O next dev abre processos filhos: o sinal vai para o grupo todo.
    process.kill(-servidor.pid, 'SIGTERM');
    await saiu;
    await esperarServidorParar();
  }
  await db?.fechar();
});

test('a Thrust cria a empresa e o convite do administrador fica em aberto', async () => {
  // No modo dev a página compila no primeiro acesso: espera a rede parar antes de preencher.
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await entrar(ADMIN);

  await pagina.getByRole('navigation', { name: 'Módulos' }).getByRole('link', { name: 'Usuários' }).click();
  await pagina.waitForURL(`${BASE}/usuarios/pessoas`);
  await pagina.getByRole('navigation', { name: 'Usuários' }).getByRole('link', { name: 'Empresas' }).click();
  await pagina.waitForURL(`${BASE}/usuarios/empresas`);

  await pagina.getByRole('button', { name: 'Nova empresa' }).click();
  const dialogo = pagina.getByRole('dialog', { name: 'Nova empresa' });
  await dialogo.getByLabel('Nome da empresa').fill('Alfa Imóveis');
  await dialogo.getByLabel('Tipo').click();
  await pagina.getByRole('option', { name: 'Imobiliária' }).click();
  await dialogo.getByLabel('E-mail do administrador').fill(DONA.email);
  await dialogo.getByRole('button', { name: 'Criar empresa' }).click();
  await dialogo.waitFor({ state: 'detached' });
  await pagina.getByRole('listitem').filter({ hasText: 'Alfa Imóveis' }).waitFor();

  // O usuário ainda não existe: só o convite, sem token gravado até o envio.
  const usuarios = await db.pool.query(`SELECT 1 FROM "Users" WHERE email = $1`, [DONA.email]);
  assert.equal(usuarios.rowCount, 0);
  linkDoConvite = await linkDoEmail(DONA.email);
  const gravado = (await db.pool.query(`SELECT "tokenHash" FROM "Convites" WHERE email = $1`, [DONA.email])).rows[0];
  assert.ok(gravado.tokenHash && !linkDoConvite.includes(gravado.tokenHash), 'o banco guarda o hash, não o token');
});

test('quem está conectado precisa sair antes de usar o convite', async () => {
  await pagina.goto(linkDoConvite, { waitUntil: 'networkidle' });
  await pagina.getByText(`Você já está conectado ao painel como ${ADMIN.email}`).waitFor();
  await contexto.clearCookies();
  // Abrir o mesmo endereço só com o fragmento não recarrega a página: sai dela antes.
  await pagina.goto('about:blank');
});

test('o link do e-mail abre o cadastro, a pessoa cria a senha e entra', async () => {
  await pagina.goto(linkDoConvite, { waitUntil: 'networkidle' });
  await pagina.getByText('Alfa Imóveis').waitFor();
  // O token saiu da barra de endereço.
  assert.equal(pagina.url(), `${BASE}/convite`);
  assert.equal(await pagina.getByLabel('E-mail').inputValue(), DONA.email);

  await pagina.getByLabel('Nome').fill(DONA.nome);
  await pagina.getByLabel('Senha', { exact: true }).fill('curta');
  await pagina.getByLabel('Repita a senha').fill('curta');
  await pagina.getByRole('button', { name: 'Concluir cadastro' }).click();
  // O navegador segura o envio pelo tamanho mínimo: nada foi criado.
  assert.equal((await db.pool.query(`SELECT 1 FROM "Users" WHERE email = $1`, [DONA.email])).rowCount, 0);

  await pagina.getByLabel('Senha', { exact: true }).fill(DONA.senha);
  await pagina.getByLabel('Repita a senha').fill(`${DONA.senha}-outra`);
  await pagina.getByRole('button', { name: 'Concluir cadastro' }).click();
  await pagina.getByRole('alert').filter({ hasText: 'As duas senhas não são iguais.' }).waitFor();

  await pagina.getByLabel('Repita a senha').fill(DONA.senha);
  await pagina.getByRole('button', { name: 'Concluir cadastro' }).click();
  await pagina.waitForURL(`${BASE}/login?convite=aceito`);
  await pagina.getByText('Cadastro concluído.').waitFor();

  await entrar(DONA);
  const eventos = await db.pool.query(`SELECT tipo FROM "Eventos" WHERE tipo IN ('convite_aceito', 'usuario_criado')`);
  assert.equal(eventos.rowCount, 2);
});

test('o link já usado não abre o cadastro de novo', async () => {
  const outra = await contexto.newPage();
  await outra.goto(linkDoConvite, { waitUntil: 'networkidle' });
  // A dona está conectada neste navegador: a conferência do token é feita pela rota.
  const token = linkDoConvite.split('#')[1];
  const r = await postarConvite('consultar', { token });
  assert.equal(r.status, 400);
  assert.deepEqual(await r.json(), { erro: 'convite_invalido' });
  await outra.close();
});

test('a administradora da empresa vê só a empresa dela e convida outra pessoa', async () => {
  await pagina.goto(`${BASE}/usuarios`, { waitUntil: 'networkidle' });
  await pagina.waitForURL(`${BASE}/usuarios/pessoas`);
  await pagina.getByRole('heading', { name: 'Alfa Imóveis' }).waitFor();
  const abas = pagina.getByRole('navigation', { name: 'Usuários' });
  assert.equal(await abas.getByRole('link', { name: 'Empresas' }).count(), 0);
  assert.equal(await pagina.getByLabel('Empresa', { exact: true }).count(), 0);

  // Pedir outra empresa pelo endereço não muda nada: continua na dela.
  await pagina.goto(`${BASE}/usuarios/pessoas?empresa=${tenantThrust}`, { waitUntil: 'networkidle' });
  await pagina.getByRole('heading', { name: 'Alfa Imóveis' }).waitFor();
  assert.equal(await pagina.getByText(ADMIN.email).count(), 0);
  const empresas = await pagina.goto(`${BASE}/usuarios/empresas`);
  assert.equal(empresas?.status(), 404);
  // E pela rota, a empresa dos outros responde como se não existisse.
  const cookies = (await contexto.cookies()).map((c) => `${c.name}=${c.value}`).join('; ');
  const alheio = await fetch(`${BASE}/api/tenants/${tenantThrust}/convites`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE, cookie: cookies },
    body: JSON.stringify({ email: 'x@alfa.test', papelId: '00000000-0000-7000-8000-000000000000' }),
  });
  assert.equal(alheio.status, 404);

  await pagina.goto(`${BASE}/usuarios/pessoas`, { waitUntil: 'networkidle' });
  await pagina.getByRole('button', { name: 'Convidar pessoa' }).click();
  const dialogo = pagina.getByRole('dialog', { name: 'Convidar pessoa' });
  await dialogo.getByLabel('E-mail').fill('colega@alfa.test');
  await dialogo.getByLabel('Papel').click();
  await pagina.getByRole('option', { name: 'Administrador' }).click();
  await dialogo.getByRole('button', { name: 'Enviar convite' }).click();
  await dialogo.waitFor({ state: 'detached' });
  await pagina.getByRole('listitem').filter({ hasText: 'colega@alfa.test' }).waitFor();

  const convite = (
    await db.pool.query(
      `SELECT c.status, t.nome FROM "Convites" c JOIN "Tenants" t ON t.id = c."tenantId" WHERE c.email = $1`,
      ['colega@alfa.test'],
    )
  ).rows[0];
  assert.deepEqual([convite.status, convite.nome], ['pendente', 'Alfa Imóveis']);
});

test('a administradora cria um papel, reenvia e revoga convite, troca o papel de uma pessoa e remove o acesso', async () => {
  // Papel novo, com uma permissão marcada, e depois editado.
  await pagina.getByRole('navigation', { name: 'Usuários' }).getByRole('link', { name: 'Papéis' }).click();
  await pagina.waitForURL(`${BASE}/usuarios/papeis`);
  await pagina.getByRole('button', { name: 'Novo papel' }).click();
  let dialogo = pagina.getByRole('dialog', { name: 'Novo papel' });
  await dialogo.getByLabel('Nome').fill('Atendente');
  await dialogo.getByLabel('Responder conversas').click();
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await dialogo.waitFor({ state: 'detached' });
  const linhaDoPapel = pagina.getByRole('listitem').filter({ hasText: 'Atendente' });
  await linhaDoPapel.getByText('Responder conversas').waitFor();

  await linhaDoPapel.getByRole('button', { name: 'Editar' }).click();
  dialogo = pagina.getByRole('dialog', { name: 'Editar papel' });
  await dialogo.getByLabel('Ver alertas').click();
  await dialogo.getByRole('button', { name: 'Salvar' }).click();
  await dialogo.waitFor({ state: 'detached' });
  await linhaDoPapel.getByText('Ver alertas').waitFor();
  const chaves = await db.pool.query(
    `SELECT p.chave FROM "Permissions" p JOIN "Roles" r ON r.id = p."roleId" WHERE r.nome = 'Atendente' ORDER BY p.chave`,
  );
  assert.deepEqual(
    chaves.rows.map((r) => r.chave),
    ['alertas.ver', 'conversas.responder'],
  );
  // O papel Administrador aparece, sem os botões de editar e remover.
  const protegido = pagina.getByRole('listitem').filter({ hasText: 'Administrador' });
  assert.equal(await protegido.getByRole('button').count(), 0);

  // A colega aceita o convite (pelo link do e-mail, direto na rota) e aparece na lista.
  const token = (await linkDoEmail('colega@alfa.test')).split('#')[1];
  const aceite = await postarConvite('aceitar', { token, nome: 'Colega Alfa', senha: 'senha-da-colega-e2e' });
  assert.equal(aceite.status, 200);
  await pagina.goto(`${BASE}/usuarios/pessoas`, { waitUntil: 'networkidle' });
  const linhaDaColega = pagina.getByRole('listitem').filter({ hasText: 'colega@alfa.test' });
  await linhaDaColega.getByText('Colega Alfa').waitFor();

  // Troca o papel dela, de Administrador para Atendente.
  await linhaDaColega.getByLabel('Papel de Colega Alfa').click();
  await pagina.getByRole('option', { name: 'Atendente' }).click();
  await pagina.getByText('Papel alterado.').waitFor();
  const papel = await db.pool.query(
    `SELECT r.nome FROM "TenantUsers" tu JOIN "Roles" r ON r.id = tu."roleId" JOIN "Users" u ON u.id = tu."userId" WHERE u.email = $1`,
    ['colega@alfa.test'],
  );
  assert.equal(papel.rows[0].nome, 'Atendente');
  // Quem vê a lista não troca o próprio papel nem se remove.
  const minhaLinha = pagina.getByRole('listitem').filter({ hasText: DONA.email });
  assert.equal(await minhaLinha.getByRole('button', { name: 'Remover' }).isDisabled(), true);

  // Convite novo: reenviar antes de um minuto do envio é recusado, e revogar tira da lista.
  await pagina.getByRole('button', { name: 'Convidar pessoa' }).click();
  dialogo = pagina.getByRole('dialog', { name: 'Convidar pessoa' });
  await dialogo.getByLabel('E-mail').fill('terceira@alfa.test');
  await dialogo.getByLabel('Papel').click();
  await pagina.getByRole('option', { name: 'Atendente' }).click();
  await dialogo.getByRole('button', { name: 'Enviar convite' }).click();
  await dialogo.waitFor({ state: 'detached' });
  const linhaDoConvite = pagina.getByRole('listitem').filter({ hasText: 'terceira@alfa.test' });
  await linhaDoConvite.getByText('Enviando').waitFor();
  await linkDoEmail('terceira@alfa.test');
  await linhaDoConvite.getByRole('button', { name: 'Reenviar' }).click();
  await pagina.getByText('Espere um minuto antes de reenviar.').waitFor();
  await linhaDoConvite.getByText('Enviado', { exact: true }).waitFor();
  await linhaDoConvite.getByRole('button', { name: 'Revogar' }).click();
  await linhaDoConvite.waitFor({ state: 'detached' });
  const revogado = await db.pool.query(`SELECT status, "tokenHash" FROM "Convites" WHERE email = $1`, [
    'terceira@alfa.test',
  ]);
  assert.deepEqual(revogado.rows, [{ status: 'revogado', tokenHash: null }]);

  // Remove o acesso da colega, com confirmação.
  await linhaDaColega.getByRole('button', { name: 'Remover' }).click();
  dialogo = pagina.getByRole('dialog', { name: 'Remover acesso' });
  await dialogo.getByRole('button', { name: 'Remover acesso' }).click();
  await dialogo.waitFor({ state: 'detached' });
  await linhaDaColega.waitFor({ state: 'detached' });
  const vinculos = await db.pool.query(
    `SELECT 1 FROM "TenantUsers" tu JOIN "Users" u ON u.id = tu."userId" WHERE u.email = $1`,
    ['colega@alfa.test'],
  );
  assert.equal(vinculos.rowCount, 0);

  // O papel sem ninguém pode ser removido.
  await pagina.goto(`${BASE}/usuarios/papeis`, { waitUntil: 'networkidle' });
  await pagina.getByRole('listitem').filter({ hasText: 'Atendente' }).getByRole('button', { name: 'Remover' }).click();
  dialogo = pagina.getByRole('dialog', { name: 'Remover papel' });
  await dialogo.getByRole('button', { name: 'Remover papel' }).click();
  await dialogo.waitFor({ state: 'detached' });
  assert.equal((await db.pool.query(`SELECT 1 FROM "Roles" WHERE nome = 'Atendente'`)).rowCount, 0);
});

test('a Thrust troca de aba sem perder a empresa que está gerindo', async () => {
  await contexto.clearCookies();
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await entrar(ADMIN);
  const alfa = (await db.pool.query(`SELECT id FROM "Tenants" WHERE nome = 'Alfa Imóveis'`)).rows[0].id;
  await pagina.goto(`${BASE}/usuarios/pessoas?empresa=${alfa}`, { waitUntil: 'networkidle' });
  await pagina.getByRole('heading', { name: 'Alfa Imóveis' }).waitFor();
  await pagina.getByText(DONA.email).waitFor();

  await pagina.getByRole('navigation', { name: 'Usuários' }).getByRole('link', { name: 'Papéis' }).click();
  await pagina.waitForURL(`${BASE}/usuarios/papeis?empresa=${alfa}`);
  // Os papéis são os da Alfa, e não os da Thrust.
  await pagina.getByRole('listitem').filter({ hasText: 'Administrador' }).waitFor();
  assert.equal(await pagina.getByText('admin_thrust').count(), 0);
});

test('as rotas públicas do convite recusam outra origem e limitam as tentativas por IP', async () => {
  const token = 'A'.repeat(43);
  assert.equal((await postarConvite('aceitar', { token }, 'https://outro.test')).status, 403);

  let ultima = 0;
  for (let i = 0; i < 11; i++) {
    ultima = (await postarConvite('aceitar', { token, nome: 'X', senha: 'uma-senha-bem-comprida' })).status;
  }
  assert.equal(ultima, 429);
});
