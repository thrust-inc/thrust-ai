// O convite de ponta a ponta no worker: o painel convida, a task envia o e-mail, e o token que
// chegou no e-mail conclui o cadastro.
import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, limparTabelas, novoPool } from '../../../../packages/domain/test/integration/banco.ts';
import {
  criarDb,
  relogioFixo,
  semearAdmin,
  resolverCtxUsuario,
  criarTenant,
  aceitarConvite,
  CTX_SISTEMA,
} from '@thrust/domain';
import { criarEmailSimulador } from '@thrust/email';
import { criarTasks } from '../../src/tasks/index.ts';
import { drenar } from './apoio.ts';

const db = criarDb(novoPool());
const pool = novoPool();
// Os jobs sem run_at usam o now() do banco: o relógio do teste fica à frente do relógio real.
const T0 = new Date(Math.ceil(Date.now() / 1000) * 1000 + 3600_000);
const URL_PAINEL = 'https://painel.thrust.test';

before(recriarBanco);
beforeEach(() => limparTabelas(pool));
after(async () => {
  await pool.end();
  await db.fechar();
});

test('a task enviarConvite manda o link, e o token do e-mail conclui o cadastro', async () => {
  const relogio = relogioFixo(T0);
  const email = criarEmailSimulador();
  const tasks = criarTasks({ db, relogio, email, urlPainel: URL_PAINEL } as never);
  const admin = await semearAdmin(
    db,
    { email: 'admin@thrust.test', nome: 'Admin', senha: 'senha-longa-do-admin' },
    relogio,
  );
  const ctx = await resolverCtxUsuario(db, admin.userId);

  const criado = await criarTenant(
    db,
    ctx,
    { nome: 'Alfa', tipo: 'imobiliaria', emailAdmin: 'dona@alfa.test', nomeAdmin: 'Dona Alfa' },
    relogio,
  );
  assert.ok(criado.ok);
  assert.deepEqual(await drenar(db, tasks, relogio), ['enviarConvite']);

  assert.equal(email.enviados.length, 1);
  const mensagem = email.enviados[0]!;
  assert.equal(mensagem.para, 'dona@alfa.test');
  const token = mensagem.texto.match(/https:\/\/painel\.thrust\.test\/convite#([A-Za-z0-9_-]{43})/)?.[1];
  assert.ok(token);

  assert.deepEqual(await aceitarConvite(db, { token, nome: 'Dona Alfa', senha: 'uma-senha-bem-comprida' }, relogio), {
    ok: true,
  });
  const usuario = await db.cliente(CTX_SISTEMA).users.findUniqueOrThrow({ where: { email: 'dona@alfa.test' } });
  assert.equal((await resolverCtxUsuario(db, usuario.id)).tenantId, criado.tenantId);
});

test('sem e-mail configurado nas dependências, a task falha em vez de sumir com o convite', async () => {
  const tasks = criarTasks({ db, relogio: relogioFixo(T0) } as never);
  await assert.rejects(
    async () => tasks.enviarConvite!({ conviteId: '00000000-0000-7000-8000-000000000000' }, {} as never),
    /e-mail/,
  );
});
