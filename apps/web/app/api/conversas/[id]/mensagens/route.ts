// Resposta da equipe ao lead. Do corpo só o texto é lido: o tenant e o autor vêm da sessão.
import { relogioDoSistema, responderComoHumano } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA, respostaDoChat } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  const corpo = (await req.json().catch(() => null)) as { texto?: unknown } | null;
  const texto = typeof corpo?.texto === 'string' ? corpo.texto : '';
  return comSessao(async (sessao) =>
    respostaDoChat(await responderComoHumano(db(), sessao.ctx, id, texto, relogioDoSistema)),
  );
}
