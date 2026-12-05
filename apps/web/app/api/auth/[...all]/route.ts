// Rotas do login (entrar, sair, sessão). Quem atende é o @thrust/domain.
import { acesso } from '../../../../lib/acesso.ts';

export const dynamic = 'force-dynamic';

const tratar = (req: Request) => acesso().tratar(req);

export { tratar as GET, tratar as POST };
