// Alguém da equipe abriu a conversa: os avisos de handoff dela passam a ter vistaEm e vistaPor (B5).
import { marcarAvisosVistos, relogioDoSistema } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) => {
    const marcados = await marcarAvisosVistos(db(), sessao.ctx, { conversaId: id }, relogioDoSistema);
    return Response.json({ marcados });
  });
}
