// Cancela um convite que ainda não foi aceito.
import { revogarConvite, relogioDoSistema } from '@thrust/domain';
import { comSessaoEOrigem, ehUuid, NAO_ENCONTRADO, respostaDeUsuarios } from '../../../../../../../lib/api.ts';
import { db } from '../../../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ tenantId: string; id: string }> }) {
  const { tenantId, id } = await params;
  if (!ehUuid(tenantId) || !ehUuid(id)) return NAO_ENCONTRADO();
  return comSessaoEOrigem(req, async (sessao) =>
    respostaDeUsuarios(await revogarConvite(db(), sessao.ctx, { tenantId, conviteId: id }, relogioDoSistema)),
  );
}
