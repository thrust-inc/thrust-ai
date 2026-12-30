// O especialista marca a visita do lead da conversa: lê os horários livres do produto (GET) e
// marca num deles (POST).
import { horariosParaVisita, marcarVisitaPeloPainel, relogioDoSistema } from '@thrust/domain';
import { comSessao, comSessaoEOrigem, ehUuid, NAO_ENCONTRADA, respostaDaVisita } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessao(async (sessao) =>
    respostaDaVisita(await horariosParaVisita(db(), sessao.ctx, id, relogioDoSistema)),
  );
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessaoEOrigem(req, async (sessao, { horario }) => {
    if (typeof horario !== 'string') return Response.json({ erro: 'parametro_invalido' }, { status: 400 });
    const p = { conversaId: id, horario: new Date(horario) };
    return respostaDaVisita(await marcarVisitaPeloPainel(db(), sessao.ctx, p, relogioDoSistema));
  });
}
