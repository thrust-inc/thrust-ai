// E2E das mensagens com opções: no simulador, a pessoa faz o papel do lead e toca no botão ou no
// item da lista; no CHAT, a equipe lê as opções que saíram e vê se o lead tocou ou escreveu.
//
// O agente não roda aqui: a mensagem com opções é gravada pela mesma função do DOMAIN que a tool
// dele chama, e a mensagem do simulador é processada pela ENTRADA no lugar do worker.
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
  pegarTurnPendente,
  processarEvento,
  registrarEventoEntrada,
  relogioDoSistema,
  responder,
  semearAdmin,
  type Db,
  type OpcoesEnviadas,
  type Relogio,
} from '@thrust/domain';
import { criarCanalSimulador, payloadSimulador, PHONE_NUMBER_ID_SIMULADOR } from '@thrust/channel';
import { recriarBanco, URL_TESTE } from '../../../../packages/domain/test/integration/banco.ts';
import { criarCanal, conversaDoLead } from '../../../../packages/domain/test/integration/conversa.ts';

const PORTA = Number(process.env.E2E_PORTA ?? 3111);
const BASE = `http://localhost:${PORTA}`;
const ADMIN = { email: 'equipe@thrust.test', nome: 'Júlia da Equipe', senha: 'senha-longa-da-equipe-e2e' };
/** O telefone que a tela do simulador traz preenchido. */
const TELEFONE = '5511900000001';
const raizWeb = fileURLToPath(new URL('../..', import.meta.url));

const MORADIA: OpcoesEnviadas = {
  objetivo: 'moradia',
  formato: 'botoes',
  itens: [
    { id: 'moradia:aluguel', rotulo: 'Moro de aluguel' },
    { id: 'moradia:familia', rotulo: 'Moro com a família' },
    { id: 'moradia:propria', rotulo: 'Tenho casa própria' },
  ],
};
const RENDA: OpcoesEnviadas = {
  objetivo: 'renda',
  formato: 'lista',
  itens: [
    { id: 'renda:ate_2500', rotulo: 'Até R$ 2.500' },
    { id: 'renda:de_2500_a_4000', rotulo: 'De R$ 2.500 a R$ 4.000' },
    { id: 'renda:de_4000_a_6000', rotulo: 'De R$ 4.000 a R$ 6.000' },
    { id: 'renda:acima_6000', rotulo: 'Acima de R$ 6.000' },
  ],
};

let db: Db;
let servidor: ChildProcess;
let navegador: Browser;
let pagina: Page;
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

/** O papel do worker: processa o que a tela do simulador gravou em EventosEntrada. */
async function processarEntrada(): Promise<void> {
  const limite = Date.now() + 15_000;
  while (Date.now() < limite) {
    const { rows } = await db.pool.query(`SELECT id FROM "EventosEntrada" WHERE "dataProcessamento" IS NULL`);
    if (rows.length) {
      for (const { id } of rows) {
        await processarEvento(db, id, { relogio: relogioDoSistema, lerEventos: criarCanalSimulador().lerEventos });
      }
      return;
    }
    await new Promise((ok) => setTimeout(ok, 200));
  }
  throw new Error('a tela do simulador não gravou a mensagem do lead');
}

/** O papel do agente: responde ao turno pendente com uma pergunta e as opções dela. */
async function perguntar(texto: string, opcoes: OpcoesEnviadas): Promise<void> {
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'e2e', relogio: daquiAPouco });
  assert.ok(pego, 'o turno da mensagem do lead deveria estar pendente');
  // A resposta é gravada na hora de verdade: adiantada, ficaria depois da próxima mensagem do lead.
  const r = await responder(db, { turnId: pego.id, workerId: 'e2e' }, { texto, opcoes }, relogioDoSistema);
  assert.ok(r.ok);
  await db.pool.query(`UPDATE "Turns" SET status = 'ok', "lockedUntil" = NULL WHERE id = $1`, [pego.id]);
}

const entradas = async () =>
  (
    await db.pool.query(
      `SELECT texto, "opcaoId" FROM "Mensagens" WHERE "conversaId" = $1 AND direcao = 'entrada' ORDER BY "createdAt", id`,
      [conversaId],
    )
  ).rows;

before(async () => {
  await recriarBanco();
  db = criarDb(criarPool(URL_TESTE, 5));
  await criarCanal(db.pool);
  await semearAdmin(db, ADMIN, relogioDoSistema);
  await db
    .cliente(CTX_SISTEMA)
    .waAccounts.create({ data: { wabaId: PHONE_NUMBER_ID_SIMULADOR, phoneNumberId: PHONE_NUMBER_ID_SIMULADOR } });

  // O lead escreve pelo simulador, e o agente pergunta com três botões.
  const payload = payloadSimulador({ telefone: TELEFONE, nome: 'Lead de teste', texto: 'oi', data: new Date() });
  await registrarEventoEntrada(db, payload, relogioDoSistema);
  await processarEntrada();
  conversaId = (await conversaDoLead(db.pool, TELEFONE)).id;
  await perguntar('Onde você mora hoje?', MORADIA);

  servidor = spawn('npx', ['next', 'dev', '--port', String(PORTA)], {
    cwd: raizWeb,
    detached: true,
    stdio: 'ignore',
    env: {
      ...ambienteSemRunner(),
      DATABASE_URL: URL_TESTE,
      BETTER_AUTH_URL: BASE,
      BETTER_AUTH_SECRET: 'segredo-do-e2e-com-mais-de-32-caracteres',
      SIMULADOR_ATIVO: 'true',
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

test('no simulador o lead toca no botão e no item da lista, e o CHAT mostra as opções e o toque', async () => {
  // No modo dev a página compila no primeiro acesso: espera a rede parar antes de preencher.
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await pagina.getByLabel('E-mail').fill(ADMIN.email);
  await pagina.getByLabel('Senha').fill(ADMIN.senha);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/hoje`);

  // A pergunta chega com os três botões, e o toque manda o rótulo com o id da opção.
  await pagina.goto(`${BASE}/atendimento/simulador`, { waitUntil: 'networkidle' });
  await pagina.getByText('Onde você mora hoje?').waitFor();
  const botoes = pagina.getByRole('group', { name: 'Botões da mensagem' });
  assert.equal(await botoes.getByRole('button').count(), 3);
  await botoes.getByRole('button', { name: 'Moro de aluguel' }).click();
  await processarEntrada();
  assert.deepEqual(await entradas(), [
    { texto: 'oi', opcaoId: null },
    { texto: 'Moro de aluguel', opcaoId: 'moradia:aluguel' },
  ]);
  // Respondida, a mensagem fica com as opções apagadas, sem botão para tocar.
  await pagina.getByText('tocou no botão').waitFor();
  await botoes.waitFor({ state: 'detached' });
  assert.equal(await pagina.getByRole('list', { name: 'Botões da mensagem' }).getByRole('listitem').count(), 3);

  // A pergunta seguinte chega em lista: ela abre pelo "Ver opções", como no WhatsApp.
  await perguntar('Em qual destas faixas fica a renda de vocês?', RENDA);
  await pagina.getByRole('button', { name: 'Ver opções' }).click();
  const lista = pagina.getByRole('list', { name: 'Opções da lista' });
  assert.equal(await lista.getByRole('button').count(), 4);
  await lista.getByRole('button', { name: 'De R$ 2.500 a R$ 4.000' }).click();
  await processarEntrada();
  assert.deepEqual((await entradas()).at(-1), { texto: 'De R$ 2.500 a R$ 4.000', opcaoId: 'renda:de_2500_a_4000' });
  await pagina.getByText('tocou na lista').waitFor();

  // Escrever continua valendo, e a mensagem vai sem id de opção.
  await perguntar('E onde você mora hoje, mesmo?', MORADIA);
  await pagina.getByRole('group', { name: 'Botões da mensagem' }).waitFor();
  await pagina.getByLabel('Mensagem do lead').fill('com meus pais');
  await pagina.getByRole('button', { name: 'Enviar' }).click();
  await processarEntrada();
  assert.deepEqual((await entradas()).at(-1), { texto: 'com meus pais', opcaoId: null });
  await pagina.getByText('escreveu').waitFor();

  // No CHAT a equipe só lê: as opções abaixo da mensagem, o formato no rodapé e como o lead respondeu.
  await pagina.goto(`${BASE}/atendimento/conversas/${conversaId}`, { waitUntil: 'networkidle' });
  const conversa = pagina.getByRole('region', { name: 'Conversa' });
  await conversa.getByText('Onde você mora hoje?', { exact: true }).waitFor();
  assert.equal(await conversa.getByRole('button', { name: 'Moro de aluguel' }).count(), 0);
  assert.equal(await conversa.getByRole('list', { name: 'Botões da mensagem' }).count(), 2);
  assert.equal(await conversa.getByRole('list', { name: 'Opções da lista' }).getByRole('listitem').count(), 4);
  assert.equal(await conversa.getByText('3 botões').count(), 2);
  await conversa.getByText('lista de 4').waitFor();
  await conversa.getByText('tocou no botão').waitFor();
  await conversa.getByText('tocou na lista').waitFor();
  await conversa.getByText('· escreveu').waitFor();
});
