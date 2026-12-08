// Manda o e-mail do convite de novo. O link do e-mail anterior deixa de valer.
import { reenviarConvite, relogioDoSistema } from '@thrust/domain';
import { comSessaoEOrigem, ehUuid, NAO_ENCONTRADO, respostaDeUsuarios } from '../../../../../../../lib/api.ts';
import { db } from '../../../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ tenantId: string; id: string }> }) {
  const { tenantId, id } = await params;
  if (!ehUuid(tenantId) || !ehUuid(id)) return NAO_ENCONTRADO();
  return comSessaoEOrigem(req, async (sessao) =>
    respostaDeUsuarios(await reenviarConvite(db(), sessao.ctx, { tenantId, conviteId: id }, relogioDoSistema)),
  );
}
