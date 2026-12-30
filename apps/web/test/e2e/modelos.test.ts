// E2E da aba Modelos (etapa 6 dos modelos de atendimento): a definição aparece para leitura, e as
// retomadas são montadas e salvas na tela, com as regras do prazo e do template.
//
// Navegador: `npx playwright install chromium`, ou E2E_CANAL=chrome para usar o Chrome instalado.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { criarDb, criarPool, relogioDoSistema, semearAdmin, type Db } from '@thrust/domain';
import { recriarBanco, URL_TESTE } from '../../../../packages/domain/test/integration/banco.ts';
import { criarCanal } from '../../../../packages/domain/test/integration/conversa.ts';

const PORTA = Number(process.env.E2E_PORTA ?? 3111);
const BASE = `http://localhost:${PORTA}`;
const ADMIN = { email: 'equipe@thrust.test', nome: 'Júlia da Equipe', senha: 'senha-longa-da-equipe-e2e' };
const raizWeb = fileURLToPath(new URL('../..', import.meta.url));
const PASTA_MODELOS = fileURLToPath(
  new URL('../../../../packages/domain/test/unit/atendimento/modelos', import.meta.url),
);

let db: Db;
let servidor: ChildProcess;
let navegador: Browser;
let pagina: Page;
let adminId: string;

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

const retomadas = async () =>
  (
    await db.pool.query(
      `SELECT ordem, "prazoMinutos", template, orientacao, "updatedBy" FROM "Retomadas" WHERE modelo = 'teste' ORDER BY ordem`,
    )
  ).rows;

async function esperar<T>(ler: () => Promise<T>, pronto: (v: T) => boolean): Promise<T> {
  const limite = Date.now() + 15_000;
  for (;;) {
    const v = await ler();
    if (pronto(v) || Date.now() > limite) return v;
    await new Promise((ok) => setTimeout(ok, 200));
  }
}

before(async () => {
  await recriarBanco();
  db = criarDb(criarPool(URL_TESTE, 5));
  const { produtoId, waAccountId } = await criarCanal(db.pool);
  adminId = (await semearAdmin(db, ADMIN, relogioDoSistema)).userId;
  await db.pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $1`, [produtoId]);
  await db.pool.query(
    `INSERT INTO "Templates" (id, "waAccountId", nome, idioma, categoria, corpo, "statusAprovacao", finalidade, "updatedAt")
     VALUES (gen_random_uuid(), $1, 'retomada_2', 'pt_BR', 'MARKETING', 'Oi, {{nome}}!', 'aprovado', 'outra', now())`,
    [waAccountId],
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
      PASTA_MODELOS,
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

test('quem gere o atendimento lê o modelo e monta as retomadas, com template obrigatório acima de 24 horas', async () => {
  // No modo dev a página compila no primeiro acesso: espera a rede parar antes de preencher.
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await pagina.getByLabel('E-mail').fill(ADMIN.email);
  await pagina.getByLabel('Senha').fill(ADMIN.senha);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/hoje`);

  // A aba aparece para quem tem a permissão, e o modelo vem do arquivo da definição.
  await pagina.getByRole('navigation', { name: 'Atendimento' }).getByRole('link', { name: 'Modelos' }).click();
  await pagina.getByRole('heading', { name: 'Modelo de teste' }).waitFor();
  await pagina.getByText('Usado por Residencial Teste').waitFor();
  const objetivos = pagina.getByRole('region', { name: 'Objetivos, em ordem' });
  assert.equal(await objetivos.getByRole('listitem').count(), 4);
  await objetivos.getByText('Botões: Moro de aluguel · Moro com a família · Moro em casa própria').waitFor();
  await pagina
    .getByRole('region', { name: 'Passagens ao especialista' })
    .getByText('A agente decide')
    .first()
    .waitFor();

  // A primeira retomada, de 20 horas, pode ficar sem template.
  const secao = pagina.getByRole('region', { name: 'Retomadas' });
  const salvar = secao.getByRole('button', { name: 'Salvar retomadas' });
  await secao.getByRole('button', { name: 'Adicionar retomada' }).click();
  const primeira = secao.getByRole('listitem', { name: 'Retomada 1' });
  await primeira.getByLabel('Prazo', { exact: true }).fill('20');
  await primeira.getByLabel('Unidade do prazo da retomada 1').selectOption('horas');
  await primeira.getByLabel('Orientação para a agente').fill('Retomar a dúvida que ficou aberta.');
  await primeira.getByText('Opcional até 24 horas').waitFor();

  // A segunda, de 3 dias, não salva sem template.
  await secao.getByRole('button', { name: 'Adicionar retomada' }).click();
  const segunda = secao.getByRole('listitem', { name: 'Retomada 2' });
  await segunda.getByLabel('Prazo', { exact: true }).fill('3');
  await segunda.getByRole('alert').getByText('prazo acima de 24 horas só sai por template aprovado').waitFor();
  assert.equal(await salvar.isDisabled(), true);
  await segunda.getByLabel('Template').selectOption('retomada_2');
  await salvar.click();
  const salvas = await esperar(retomadas, (r) => r.length === 2);
  assert.deepEqual(salvas, [
    {
      ordem: 1,
      prazoMinutos: 1200,
      template: null,
      orientacao: 'Retomar a dúvida que ficou aberta.',
      updatedBy: adminId,
    },
    { ordem: 2, prazoMinutos: 4320, template: 'retomada_2', orientacao: null, updatedBy: adminId },
  ]);

  // Prazo menor que o da anterior é avisado na tela.
  await segunda.getByLabel('Prazo', { exact: true }).fill('0,5');
  await segunda.getByRole('alert').getByText('maior que o da retomada anterior').waitFor();
  assert.equal(await salvar.isDisabled(), true);

  // Depois de recarregar, a lista salva volta, e remover uma retomada também salva.
  await pagina.reload({ waitUntil: 'networkidle' });
  assert.equal(
    await secao.getByRole('listitem', { name: 'Retomada 2' }).getByLabel('Prazo', { exact: true }).inputValue(),
    '3',
  );
  await secao.getByRole('button', { name: 'Remover a retomada 2' }).click();
  await salvar.click();
  assert.equal((await esperar(retomadas, (r) => r.length === 1)).length, 1);
});
