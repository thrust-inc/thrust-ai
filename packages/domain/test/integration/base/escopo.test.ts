import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { recriarBanco, novoPool } from '../banco.ts';
import { criarDb, ErroSemCtx, CTX_SISTEMA, TABELAS_COM_ESCOPO } from '../../../src/index.ts';

const db = criarDb(novoPool());
before(recriarBanco);
after(() => db.fechar());

test('consulta a uma tabela com escopo sem ctx lança erro', async () => {
  const cliente = db.cliente();
  await assert.rejects(cliente.leads.findMany(), ErroSemCtx);
  await assert.rejects(cliente.conversas.count(), ErroSemCtx);
  await assert.rejects(cliente.mensagens.findFirst(), ErroSemCtx);
  await assert.rejects(cliente.visitas.findMany(), ErroSemCtx);
});

test('todas as tabelas com escopo recusam consulta sem ctx', async () => {
  const cliente = db.cliente() as unknown as Record<string, { count: () => Promise<number> }>;
  for (const tabela of TABELAS_COM_ESCOPO) {
    const delegate = tabela.charAt(0).toLowerCase() + tabela.slice(1);
    await assert.rejects(cliente[delegate]!.count(), ErroSemCtx, tabela);
  }
});

test('com ctx de usuário ou de sistema a consulta passa', async () => {
  const ctxUsuario = {
    ator: 'usuario' as const,
    userId: crypto.randomUUID(),
    tenantId: crypto.randomUUID(),
    permissoes: [],
  };
  assert.equal(await db.cliente(ctxUsuario).leads.count(), 0);
  assert.equal(await db.cliente(CTX_SISTEMA).leads.count(), 0);
});

test('tabela sem escopo (catálogo) não exige ctx', async () => {
  assert.equal(await db.cliente().produtos.count(), 0);
});
