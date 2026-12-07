// Uma conversa do CHAT, com as mensagens. Lida pela tela a cada poucos segundos (A18).
import { obterConversa, relogioDoSistema } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA } from '../../../../lib/api.ts';
import { db } from '../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) => {
    const conversa = await obterConversa(db(), sessao.ctx, id, relogioDoSistema);
    return conversa ? Response.json({ conversa }) : NAO_ENCONTRADA();
  });
}
