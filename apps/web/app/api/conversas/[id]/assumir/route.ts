// A equipe assume uma conversa que está com o agente (B3).
import { assumirConversa, relogioDoSistema } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA, respostaDoChat } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) => respostaDoChat(await assumirConversa(db(), sessao.ctx, id, relogioDoSistema)));
}
