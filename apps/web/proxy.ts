// Checagem rápida, antes da página: sem o cookie da sessão, nem vale consultar o banco.
// Não é a defesa: o cookie pode ser inventado, e quem confere a sessão é lib/sessao.ts.
import { NextResponse, type NextRequest } from 'next/server';
import { COOKIES_DE_SESSAO } from './lib/cookies.ts';

export function proxy(req: NextRequest) {
  if (COOKIES_DE_SESSAO.some((nome) => req.cookies.has(nome))) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith('/api/')) return NextResponse.json({ erro: 'não autenticado' }, { status: 401 });
  const login = new URL('/login', req.url);
  if (pathname !== '/') login.searchParams.set('de', pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  // Fica de fora o que funciona sem sessão: o login, as rotas do login, a página do convite e
  // as rotas dela, o health check, o ícone da aba e os arquivos do próprio Next. O casamento é
  // por prefixo: nenhuma rota do painel pode começar com "convite".
  matcher: [
    '/((?!login|sem-acesso|convite|api/convite|api/auth|api/health|_next/static|_next/image|favicon.ico|icon.svg).*)',
  ],
};
