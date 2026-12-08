// Uma pessoa do cliente: trocar o papel (PATCH) ou tirar o acesso (DELETE).
import { alterarPapelDoUsuario, relogioDoSistema, removerUsuario } from '@thrust/domain';
import { comSessaoEOrigem, ehUuid, NAO_ENCONTRADO, respostaDeUsuarios, texto } from '../../../../../../lib/api.ts';
import { db } from '../../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

type Contexto = { params: Promise<{ tenantId: string; userId: string }> };

export async function PATCH(req: Request, { params }: Contexto) {
  const { tenantId, userId } = await params;
  if (!ehUuid(tenantId) || !ehUuid(userId)) return NAO_ENCONTRADO();
  return comSessaoEOrigem(req, async (sessao, corpo) =>
    respostaDeUsuarios(
      await alterarPapelDoUsuario(
        db(),
        sessao.ctx,
        { tenantId, userId, papelId: texto(corpo.papelId) },
        relogioDoSistema,
      ),
    ),
  );
}

export async function DELETE(req: Request, { params }: Contexto) {
  const { tenantId, userId } = await params;
  if (!ehUuid(tenantId) || !ehUuid(userId)) return NAO_ENCONTRADO();
  return comSessaoEOrigem(req, async (sessao) =>
    respostaDeUsuarios(await removerUsuario(db(), sessao.ctx, { tenantId, userId }, relogioDoSistema)),
  );
}
