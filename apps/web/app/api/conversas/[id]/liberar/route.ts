// A equipe abre o portão de triagem de uma conversa, para o agente atender (A46).
import { liberarParaAgente, relogioDoSistema } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA, respostaDoChat } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) => respostaDoChat(await liberarParaAgente(db(), sessao.ctx, id, relogioDoSistema)));
}
