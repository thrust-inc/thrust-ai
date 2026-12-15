// E2E das mídias no CHAT: a equipe abre a conversa e vê a imagem e ouve o áudio que o lead mandou.
// Sobe o web de verdade, contra o banco de teste. O Spaces não entra: na tela, o navegador recebe
// um arquivo de teste no lugar do redirecionamento, e o redirecionamento assinado é conferido à parte.
//
// Navegador: `npx playwright install chromium`, ou E2E_CANAL=chrome para usar o Chrome instalado.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { criarDb, criarPool, relogioDoSistema, semearAdmin, type Db, type EventoCanal } from '@thrust/domain';
import { recriarBanco, URL_TESTE } from '../../../../packages/domain/test/integration/banco.ts';
import {
  criarCanal,
  conversaDoLead,
  eventoMensagem,
  receber,
} from '../../../../packages/domain/test/integration/conversa.ts';

const PORTA = Number(process.env.E2E_PORTA_MIDIA ?? 3112);
const BASE = `http://localhost:${PORTA}`;
const ADMIN = { email: 'equipe@thrust.test', nome: 'Júlia da Equipe', senha: 'senha-longa-da-equipe-e2e' };
const SPACES = 'https://midias-e2e.nyc3.digitaloceanspaces.com';
// PNG de 1 por 1.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const raizWeb = fileURLToPath(new URL('../..', import.meta.url));

let db: Db;
let servidor: ChildProcess;
let navegador: Browser;
let pagina: Page;
let conversaId: string;
/** Arquivos de mídia que a tela pediu. */
const pedidosDaTela: string[] = [];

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

const comMidia = (tipo: string, waMediaId: string, mime: string, texto = ''): EventoCanal =>
  ({ ...eventoMensagem({ texto, data: new Date() }), midia: { tipo, waMediaId, mime } }) as EventoCanal;

async function idDaMidia(waMediaId: string): Promise<string> {
  const { rows } = await db.pool.query(`SELECT id FROM "Midias" WHERE "waMediaId" = $1`, [waMediaId]);
  return rows[0].id as string;
}

before(async () => {
  await recriarBanco();
  db = criarDb(criarPool(URL_TESTE, 5));
  await criarCanal(db.pool);
  await semearAdmin(db, ADMIN, relogioDoSistema);

  // Uma imagem com legenda e um áudio, guardados, e um áudio que ficou sem arquivo.
  await receber(db, relogioDoSistema, comMidia('imagem', 'wa-imagem', 'image/png', 'É esse o prédio?'));
  await receber(db, relogioDoSistema, comMidia('audio', 'wa-audio', 'audio/ogg; codecs=opus'));
  await receber(db, relogioDoSistema, comMidia('audio', 'wa-perdido', 'audio/ogg; codecs=opus'));
  conversaId = (await conversaDoLead(db.pool)).id;
  await db.pool.query(
    `UPDATE "Midias" SET "storageKey" = 'recebidas/' || $1 || '/' || id || '.bin' WHERE "waMediaId" <> 'wa-perdido'`,
    [conversaId],
  );
  // A Moderation marcou o arquivo da imagem.
  await db.pool.query(
    `UPDATE "Midias" SET moderacao = '{violence,violence/graphic}', "moderadaEm" = now() WHERE "waMediaId" = 'wa-imagem'`,
  );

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
      SPACES_ENDPOINT: 'https://nyc3.digitaloceanspaces.com',
      SPACES_BUCKET: 'midias-e2e',
      SPACES_KEY: 'chave-e2e',
      SPACES_SECRET: 'segredo-e2e',
    },
  });
  await esperarServidor();

  navegador = await chromium.launch(process.env.E2E_CANAL ? { channel: process.env.E2E_CANAL } : {});
  pagina = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  pagina.setDefaultTimeout(30_000);
  // O Playwright não intercepta o pedido que nasce de um redirecionamento: o arquivo de teste
  // entra no endereço da rota do painel. As chamadas de pagina.request não passam por aqui.
  await pagina.route('**/api/conversas/*/midias/*', (rota) => {
    pedidosDaTela.push(new URL(rota.request().url()).pathname);
    return rota.fulfill({ status: 200, contentType: 'image/png', body: PNG });
  });
});

after(async () => {
  await navegador?.close();
  // O next dev abre processos filhos: o sinal vai para o grupo todo.
  if (servidor?.pid) process.kill(-servidor.pid, 'SIGTERM');
  await db?.fechar();
});

/** Entra no painel, se a sessão não estiver aberta, e abre a conversa do lead. */
async function abrirConversa() {
  // No modo dev a página compila no primeiro acesso: espera a rede parar antes de preencher.
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  if (new URL(pagina.url()).pathname === '/login') {
    await pagina.getByLabel('E-mail').fill(ADMIN.email);
    await pagina.getByLabel('Senha').fill(ADMIN.senha);
    await pagina.getByRole('button', { name: 'Entrar' }).click();
    await pagina.waitForURL(`${BASE}/atendimento/conversas`);
  }
  await pagina.goto(`${BASE}/atendimento/conversas/${conversaId}`);
  return pagina.getByRole('region', { name: 'Conversa' });
}

test('sem sessão, o arquivo da mídia não sai', async () => {
  const r = await fetch(`${BASE}/api/conversas/${conversaId}/midias/${await idDaMidia('wa-imagem')}`, {
    redirect: 'manual',
  });
  assert.equal(r.status, 401);
});

test('a equipe abre a imagem com um clique e tem o tocador do áudio, e o arquivo sai por um endereço assinado do Spaces', async () => {
  const conversa = await abrirConversa();

  // A conversa abre só com o texto da mensagem: a imagem só é carregada quando a equipe clica.
  const imagemId = await idDaMidia('wa-imagem');
  const imagem = conversa.getByAltText('Imagem enviada pelo lead');
  await conversa.getByText('É esse o prédio?').waitFor();
  assert.equal(await imagem.count(), 0);
  assert.deepEqual(pedidosDaTela, []);
  // Ao lado do botão, o aviso do que a Moderation marcou no arquivo.
  await conversa.getByRole('note').getByText('conteúdo sensível: violência').waitFor();
  await conversa.getByRole('button', { name: 'ver imagem' }).click();
  await imagem.waitFor();
  assert.equal(await imagem.getAttribute('src'), `/api/conversas/${conversaId}/midias/${imagemId}`);
  await pagina.waitForFunction(
    () =>
      (document.querySelector('img[alt="Imagem enviada pelo lead"]') as HTMLImageElement | null)?.naturalWidth === 1,
  );
  assert.deepEqual(pedidosDaTela, [`/api/conversas/${conversaId}/midias/${imagemId}`]);

  // O áudio guardado tem o tocador; o que ficou sem arquivo, o botão de buscar na Meta.
  const audio = conversa.getByLabel('Áudio enviado pelo lead');
  assert.equal(await audio.count(), 1);
  assert.equal(await audio.getAttribute('src'), `/api/conversas/${conversaId}/midias/${await idDaMidia('wa-audio')}`);
  assert.equal(await conversa.getByRole('button', { name: 'buscar o arquivo na Meta' }).count(), 1);

  // Com a sessão, a rota redireciona para o Spaces; a mídia sem arquivo e a de outra conversa não saem.
  const semSeguir = { maxRedirects: 0 };
  const ok = await pagina.request.get(`${BASE}/api/conversas/${conversaId}/midias/${imagemId}`, semSeguir);
  assert.equal(ok.status(), 302);
  const destino = new URL(ok.headers().location ?? '');
  assert.equal(destino.origin + destino.pathname, `${SPACES}/recebidas/${conversaId}/${imagemId}.bin`);
  assert.equal(destino.searchParams.get('X-Amz-Expires'), '300');
  assert.ok(destino.searchParams.get('X-Amz-Signature'));
  const perdido = `${BASE}/api/conversas/${conversaId}/midias/${await idDaMidia('wa-perdido')}`;
  assert.equal((await pagina.request.get(perdido, semSeguir)).status(), 404);
  const outra = `${BASE}/api/conversas/${crypto.randomUUID()}/midias/${imagemId}`;
  assert.equal((await pagina.request.get(outra, semSeguir)).status(), 404);
});

test('sem sessão, a busca da mídia não é pedida', async () => {
  const r = await fetch(`${BASE}/api/conversas/${conversaId}/midias/${await idDaMidia('wa-perdido')}/buscar`, {
    method: 'POST',
  });
  assert.equal(r.status, 401);
});

test('a equipe pede o arquivo que ficou sem guardar, e a busca vai para a fila do worker', async () => {
  const conversa = await abrirConversa();
  const resposta = pagina.waitForResponse((r) => r.url().endsWith('/buscar'));
  await conversa.getByRole('button', { name: 'buscar o arquivo na Meta' }).click();
  await conversa.getByText('buscando o arquivo na Meta…').waitFor();
  assert.equal((await resposta).status(), 200);
  const midiaId = await idDaMidia('wa-perdido');
  const { rows } = await db.pool.query(
    `SELECT j.payload FROM graphile_worker._private_jobs j
       JOIN graphile_worker._private_tasks t ON t.id = j.task_id
      WHERE t.identifier = 'buscarMidia'`,
  );
  assert.deepEqual(
    rows.map((r) => r.payload),
    [{ midiaId }],
  );
});
