// Alguém da equipe abriu a visita: o aviso dela passa a ter vistaEm e vistaPor (B5).
import { marcarAvisosVistos, relogioDoSistema } from '@thrust/domain';
import { comSessao, ehUuid } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return Response.json({ erro: 'visita inválida' }, { status: 400 });
  return comSessao(async (sessao) => {
    const marcados = await marcarAvisosVistos(db(), sessao.ctx, { visitaId: id }, relogioDoSistema);
    return Response.json({ marcados });
  });
}
