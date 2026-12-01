import { Hono } from 'hono';

export type Dependencias = { bancoOk: () => Promise<boolean> };

/** Etapa 1: só o health check. Assinatura da Meta e EventosEntrada entram na etapa 2. */
export function criarApp(deps: Dependencias) {
  const app = new Hono();
  app.get('/health', async (c) => {
    const banco = await deps.bancoOk();
    return c.json({ ok: banco, banco }, banco ? 200 : 503);
  });
  return app;
}
