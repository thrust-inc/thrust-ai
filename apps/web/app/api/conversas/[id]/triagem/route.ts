// A equipe manda de volta para a Triagem uma conversa da aba Conversas (A49).
import { enviarParaTriagem, relogioDoSistema } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA, respostaDoChat } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) => respostaDoChat(await enviarParaTriagem(db(), sessao.ctx, id, relogioDoSistema)));
}
