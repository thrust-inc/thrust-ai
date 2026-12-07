// Apoio dos testes de acesso: chama as rotas do login como o navegador chamaria, sem subir o Next.
import type { Acesso } from '../../../src/index.ts';

export const URL_BASE = 'http://localhost:3000';
export const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';
export const ADMIN = { email: 'admin@thrust.test', nome: 'Admin Thrust', senha: 'senha-longa-do-admin' };

export type Chamada = {
  ip?: string;
  origem?: string;
  urlBase?: string;
  cookie?: string;
  headers?: Record<string, string>;
};

function headersDe({ ip = '203.0.113.10', origem, urlBase = URL_BASE, cookie, headers = {} }: Chamada) {
  return {
    origin: origem ?? urlBase,
    'do-connecting-ip': ip,
    ...(cookie ? { cookie } : {}),
    ...headers,
  };
}

export function postar(acesso: Acesso, rota: string, corpo: unknown, chamada: Chamada = {}): Promise<Response> {
  const base = chamada.urlBase ?? URL_BASE;
  return acesso.tratar(
    new Request(`${base}/api/auth${rota}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headersDe(chamada) },
      body: JSON.stringify(corpo),
    }),
  );
}

export function entrar(acesso: Acesso, email: string, senha: string, chamada: Chamada = {}): Promise<Response> {
  return postar(acesso, '/sign-in/email', { email, password: senha }, chamada);
}

/** Os cookies de uma resposta, no formato do header Cookie da requisição seguinte. */
export function cookieDe(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

export function headersComCookie(cookie: string, extras: Record<string, string> = {}): Headers {
  return new Headers({ cookie, ...extras });
}
