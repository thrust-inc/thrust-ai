// A equipe pede o arquivo de um áudio ou imagem do lead que o turno não guardou. O worker o busca
// na Meta, e a tela mostra o arquivo na próxima leitura da conversa.
import { pedirBuscaDaMidia, relogioDoSistema } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA, respostaDoChat } from '../../../../../../../lib/api.ts';
import { db } from '../../../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string; midiaId: string }> }) {
  const { id, midiaId } = await params;
  if (!ehUuid(id) || !ehUuid(midiaId)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) =>
    respostaDoChat(await pedirBuscaDaMidia(db(), sessao.ctx, { conversaId: id, midiaId }, relogioDoSistema)),
  );
}
