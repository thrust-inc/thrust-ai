// Quem está logado: nome, tenant e permissões, lidos da sessão.
import { sessaoOuRecusa } from '../../../lib/sessao.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { sessao, recusa } = await sessaoOuRecusa();
  if (recusa) return recusa;
  return Response.json({
    nome: sessao.nome,
    email: sessao.email,
    tenantId: sessao.ctx.tenantId,
    permissoes: sessao.ctx.permissoes,
  });
}
