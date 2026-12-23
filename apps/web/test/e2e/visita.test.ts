// E2E da visita marcada pelo especialista (etapa 4 dos modelos de atendimento): a conversa que o
// agente passou para confirmar o horário aparece na aba Visitas, o especialista marca, remarca e
// cancela, o corretor lê o resumo, e a visita também pode ser marcada pelo painel da conversa.
//
// O agente não roda aqui: a passagem é feita pela mesma função do DOMAIN que a tool dele chama.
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
const raizWeb = fileURLToPath(new URL('../..', import.meta.url));
/** O modelo de teste do DOMAIN: tem agendamento pelo especialista e resumo da visita. */
const PASTA_MODELOS = fileURLToPath(
  new URL('../../../../packages/domain/test/unit/atendimento/modelos', import.meta.url),
);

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

const visitas = async () =>
  (await db.pool.query(`SELECT id, status, "dataHora", "agendadaPor" FROM "Visitas" ORDER BY "createdAt", id`)).rows;

/** Espera a mudança chegar ao banco: a tela avisa com um toast, e a gravação vem antes dele. */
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
  const { produtoId } = await criarCanal(db.pool);
  adminId = (await semearAdmin(db, ADMIN, relogioDoSistema)).userId;
  // O produto segue o modelo de teste e recebe visita todos os dias, das 9h às 18h.
  await db.pool.query(`UPDATE "Produtos" SET "modeloAtendimento" = 'teste' WHERE id = $1`, [produtoId]);
  await db.pool.query(
    `INSERT INTO "JanelasVisita" (id, "produtoId", "diaSemana", "horaInicio", "horaFim", "updatedAt")
     SELECT gen_random_uuid(), $1, dia, '09:00', '18:00', now() FROM generate_series(0, 6) AS dia`,
    [produtoId],
  );

  // O lead respondeu tudo, inclusive quando pode ir, e o agente passou a conversa para confirmar o horário.
  await receberTexto(db, relogioDoSistema, 'pode ser sábado de manhã');
  conversaId = (await conversaDoLead(db.pool)).id;
  await db.pool.query(`UPDATE "Conversas" SET "produtoAtivoId" = $2 WHERE id = $1`, [conversaId, produtoId]);
  for (const [chave, valor] of [
    ['nome', 'Marina'],
    ['moradia', 'aluguel'],
    ['renda', 'ate_4000'],
    ['convite', 'sábado de manhã'],
  ]) {
    await db.pool.query(
      `INSERT INTO "RespostasObjetivo" (id, "conversaId", chave, valor, "updatedAt") VALUES (gen_random_uuid(), $1, $2, $3, now())`,
      [conversaId, chave, valor],
    );
  }
  const pego = await pegarTurnPendente(db, { conversaId, workerId: 'e2e', relogio: daquiAPouco });
  assert.ok(pego, 'o turno da mensagem do lead deveria estar pendente');
  const r = await transferirParaHumano(
    db,
    { turnId: pego.id, workerId: 'e2e' },
    {
      motivo: 'confirmar_horario',
      mensagem: 'Vou te transferir para o especialista confirmar o horário.',
      modelo: { motivos: [], devida: 'confirmar_horario' },
    },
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

test('o especialista marca, remarca e cancela a visita, e o corretor lê o resumo', async () => {
  // No modo dev a página compila no primeiro acesso: espera a rede parar antes de preencher.
  await pagina.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await pagina.getByLabel('E-mail').fill(ADMIN.email);
  await pagina.getByLabel('Senha').fill(ADMIN.senha);
  await pagina.getByRole('button', { name: 'Entrar' }).click();
  await pagina.waitForURL(`${BASE}/atendimento/hoje`);

  // A conversa espera horário, com o que o lead disse sobre quando pode ir.
  await pagina.goto(`${BASE}/atendimento/visitas`, { waitUntil: 'networkidle' });
  const esperando = pagina.getByRole('region', { name: 'Esperando horário' });
  await esperando.getByRole('link', { name: 'Marina' }).waitFor();
  await esperando.getByText('sábado de manhã').waitFor();

  // O especialista escolhe o dia e a hora entre os horários livres do produto.
  await esperando.getByRole('button', { name: 'Marcar visita' }).click();
  const dias = esperando.getByRole('group', { name: 'Dia da visita de Marina' });
  await dias.getByRole('button').nth(1).click();
  const horas = esperando.getByRole('group', { name: 'Hora da visita de Marina' });
  await horas.getByRole('button').first().click();
  await esperando.getByRole('button', { name: 'Marcar', exact: true }).click();
  const [marcada] = await esperar(visitas, (v) => v.length === 1);
  assert.equal(marcada.status, 'agendada');
  assert.equal(marcada.agendadaPor, adminId);
  // Marcar não devolve a conversa: quem devolve é o especialista.
  assert.equal((await conversaDoLead(db.pool)).status, 'com_humano');

  // A fila esvazia, e a visita aparece com o resumo para o corretor.
  await esperando.waitFor({ state: 'detached' });
  const linha = pagina.getByRole('row', { name: /Marina/ });
  await linha.getByText('Moradia hoje').waitFor();
  await linha.getByText('Moro de aluguel').waitFor();
  await linha.getByText('Até R$ 4.000').waitFor();
  await linha.getByText('Conhecer o apartamento e fazer a análise de crédito.').waitFor();

  // Remarcar: outro dia. O dia que vem escolhido pode ser hoje, e no fim da tarde ele quase não tem hora livre.
  await linha.getByRole('button', { name: 'Remarcar' }).click();
  await linha.getByRole('group', { name: 'Dia da visita de Marina' }).getByRole('button').nth(2).click();
  await linha.getByRole('group', { name: 'Hora da visita de Marina' }).getByRole('button').first().click();
  await linha.getByRole('button', { name: 'Remarcar', exact: true }).click();
  const [remarcada] = await esperar(visitas, (v) => v[0].dataHora.getTime() !== marcada.dataHora.getTime());
  assert.notEqual(remarcada.dataHora.getTime(), marcada.dataHora.getTime());
  assert.equal(remarcada.status, 'agendada');

  // A visita remarcada pode mudar de dia na agenda, e a linha é redesenhada: recarrega antes de seguir.
  await pagina.reload({ waitUntil: 'networkidle' });

  // Cancelar pede um segundo clique.
  const depois = pagina.getByRole('row', { name: /Marina/ });
  await depois.getByRole('button', { name: 'Cancelar visita' }).click();
  await depois.getByRole('button', { name: 'Cancelar mesmo' }).click();
  const [cancelada] = await esperar(visitas, (v) => v[0].status === 'cancelada');
  assert.equal(cancelada.status, 'cancelada');
  // Sem visita, a conversa volta a esperar horário.
  await pagina.getByRole('region', { name: 'Esperando horário' }).waitFor();

  // A visita também é marcada pelo painel do lead, na conversa.
  await pagina.goto(`${BASE}/atendimento/conversas/${conversaId}?lead=1`, { waitUntil: 'networkidle' });
  const painel = pagina.getByRole('complementary', { name: 'Qualificação do lead' });
  await painel.getByRole('button', { name: 'Marcar visita' }).click();
  await painel.getByRole('group', { name: 'Hora da visita de Marina' }).getByRole('button').first().click();
  await painel.getByRole('button', { name: 'Marcar', exact: true }).click();
  const todas = await esperar(visitas, (v) => v.length === 2);
  assert.deepEqual(
    todas.map((v) => v.status),
    ['cancelada', 'agendada'],
  );
});
