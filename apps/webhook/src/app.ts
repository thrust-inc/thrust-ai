import { Hono, type Context } from 'hono';
import { assinaturaMetaValida } from '@thrust/channel';

export type Dependencias = {
  bancoOk: () => Promise<boolean>;
  /** App secret do app da Meta: valida X-Hub-Signature-256. */
  appSecret: string;
  /** Verify token cadastrado com a URL de callback. */
  verifyToken: string;
  /** Grava o payload e enfileira o job numa transação. Resolve só depois do commit. */
  registrarEvento: (payload: unknown) => Promise<void>;
};

export function criarApp(deps: Dependencias) {
  const app = new Hono();

  // /health para o health check interno do App Platform; /webhook/health para o smoke test por fora,
  // porque a rota pública preserva o prefixo /webhook.
  const health = async (c: Context) => {
    const banco = await deps.bancoOk();
    return c.json({ ok: banco, banco }, banco ? 200 : 503);
  };
  app.get('/health', health);
  app.get('/webhook/health', health);

  // Verificação da assinatura do webhook, feita pela Meta quando a URL é cadastrada.
  app.get('/webhook', (c) => {
    const modo = c.req.query('hub.mode');
    const token = c.req.query('hub.verify_token');
    if (modo !== 'subscribe' || !deps.verifyToken || token !== deps.verifyToken) return c.text('', 403);
    return c.text(c.req.query('hub.challenge') ?? '');
  });

  // Responder 200 antes do commit é o único caminho para perder mensagem: em qualquer erro, 500.
  app.post('/webhook', async (c) => {
    const corpo = await c.req.text();
    if (!assinaturaMetaValida(corpo, c.req.header('x-hub-signature-256'), deps.appSecret)) return c.text('', 401);
    let payload: unknown;
    try {
      payload = JSON.parse(corpo);
    } catch {
      return c.text('', 400);
    }
    try {
      await deps.registrarEvento(payload);
    } catch (erro) {
      console.error('webhook: falha ao gravar o evento', erro instanceof Error ? erro.message : erro);
      return c.text('', 500);
    }
    return c.text('', 200);
  });

  return app;
}
