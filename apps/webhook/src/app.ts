import { Hono, type Context } from 'hono';
import { assinaturaMetaValida, assinaturaZapichatValida } from '@thrust/channel';

export type Dependencias = {
  bancoOk: () => Promise<boolean>;
  /** App secret do app da Meta: valida X-Hub-Signature-256. */
  appSecret: string;
  /** Verify token cadastrado com a URL de callback. */
  verifyToken: string;
  /** Segredo do webhook do canal no Zapichat: valida X-Zapichat-Signature. Vazio desliga a rota. */
  segredoZapichat: string;
  /** Relógio da janela de 5 minutos da assinatura do Zapichat. */
  agora: () => Date;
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
  const receber = async (c: Context, assinaturaValida: (corpo: string) => boolean) => {
    const corpo = await c.req.text();
    if (!assinaturaValida(corpo)) return c.text('', 401);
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
  };

  app.post('/webhook', (c) =>
    receber(c, (corpo) => assinaturaMetaValida(corpo, c.req.header('x-hub-signature-256'), deps.appSecret)),
  );

  // Canal provisório: o Zapichat repassa os eventos da Meta, um por entrega, com assinatura própria.
  // Evento que o adaptador não conhece também é gravado e recebe 200: um 4xx faria o Zapichat
  // repetir a entrega até desistir dela.
  app.post('/webhook/zapichat', (c) => {
    if (!deps.segredoZapichat) return c.text('', 404);
    return receber(c, (corpo) =>
      assinaturaZapichatValida(corpo, c.req.header('x-zapichat-signature'), deps.segredoZapichat, deps.agora()),
    );
  });

  return app;
}
