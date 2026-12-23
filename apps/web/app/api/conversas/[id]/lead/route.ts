// O painel do lead no CHAT: a situação, as respostas ao modelo de atendimento e a visita agendada.
import { obterLeadDaConversa } from '@thrust/domain';
import { comSessao, ehUuid, NAO_ENCONTRADA } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';
import { modelos } from '../../../../../lib/modelos.ts';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) => {
    const lead = await obterLeadDaConversa(db(), sessao.ctx, id, modelos());
    return lead ? Response.json({ lead }) : NAO_ENCONTRADA();
  });
}
