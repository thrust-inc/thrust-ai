// O que as duas rotas públicas do convite têm em comum: origem, limite por IP e corpo em JSON.
import { consumirLimite, relogioDoSistema } from '@thrust/domain';
import { db } from './db.ts';
import { ipDe, origemValida } from './publico.ts';

const SEM_CACHE = { 'cache-control': 'no-store' };

export const responder = (corpo: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(corpo, { status, headers: { ...SEM_CACHE, ...headers } });

type Limite = { rota: string; janelaSeg: number; max: number };

/** Consultas por IP a cada 15 min: sobra para quem abre o link algumas vezes. */
export const LIMITE_CONSULTAR: Limite = { rota: 'consultar', janelaSeg: 900, max: 30 };
/** Aceites por IP a cada 15 min, certos ou errados. */
export const LIMITE_ACEITAR: Limite = { rota: 'aceitar', janelaSeg: 900, max: 10 };

/** Confere a origem e o limite e entrega o corpo da requisição ao handler. */
export async function rotaDoConvite(
  req: Request,
  limite: Limite,
  handler: (corpo: Record<string, unknown>) => Promise<Response>,
): Promise<Response> {
  const urlBase = process.env.BETTER_AUTH_URL;
  if (!urlBase) throw new Error('BETTER_AUTH_URL não definida');
  if (!origemValida(req, urlBase)) return responder({ erro: 'origem_invalida' }, 403);

  const chave = `convite:${limite.rota}:${ipDe(req.headers)}`;
  const dentro = await consumirLimite(db(), { chave, janelaSeg: limite.janelaSeg, max: limite.max }, relogioDoSistema);
  if (!dentro.ok) {
    return responder({ erro: 'muitas_tentativas' }, 429, { 'x-retry-after': String(dentro.esperaSeg) });
  }

  const corpo: unknown = await req.json().catch(() => null);
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return responder({ erro: 'convite_invalido' }, 400);
  return handler(corpo as Record<string, unknown>);
}
