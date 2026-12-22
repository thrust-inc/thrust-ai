// O especialista remarca ou cancela a visita. O corpo traz a ação e, ao remarcar, o novo horário.
import { alterarVisitaPeloPainel, relogioDoSistema } from '@thrust/domain';
import { comSessaoEOrigem, ehUuid, NAO_ENCONTRADA, respostaDaVisita } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessaoEOrigem(req, async (sessao, { acao, novoHorario }) => {
    if (acao === 'cancelar') {
      return respostaDaVisita(
        await alterarVisitaPeloPainel(db(), sessao.ctx, { visitaId: id, acao }, relogioDoSistema),
      );
    }
    if (acao !== 'remarcar' || typeof novoHorario !== 'string') {
      return Response.json({ erro: 'parametro_invalido' }, { status: 400 });
    }
    const p = { visitaId: id, acao: 'remarcar' as const, novoHorario: new Date(novoHorario) };
    return respostaDaVisita(await alterarVisitaPeloPainel(db(), sessao.ctx, p, relogioDoSistema));
  });
}
