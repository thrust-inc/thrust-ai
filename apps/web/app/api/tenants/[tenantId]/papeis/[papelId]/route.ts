// Um papel do cliente: trocar o nome e as permissões (PUT) ou remover (DELETE).
import { alterarPapel, relogioDoSistema, removerPapel } from '@thrust/domain';
import { comSessaoEOrigem, ehUuid, NAO_ENCONTRADO, respostaDeUsuarios, texto } from '../../../../../../lib/api.ts';
import { db } from '../../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

type Contexto = { params: Promise<{ tenantId: string; papelId: string }> };

export async function PUT(req: Request, { params }: Contexto) {
  const { tenantId, papelId } = await params;
  if (!ehUuid(tenantId) || !ehUuid(papelId)) return NAO_ENCONTRADO();
  return comSessaoEOrigem(req, async (sessao, corpo) =>
    respostaDeUsuarios(
      await alterarPapel(
        db(),
        sessao.ctx,
        { tenantId, papelId, nome: texto(corpo.nome), permissoes: corpo.permissoes as string[] },
        relogioDoSistema,
      ),
    ),
  );
}

export async function DELETE(req: Request, { params }: Contexto) {
  const { tenantId, papelId } = await params;
  if (!ehUuid(tenantId) || !ehUuid(papelId)) return NAO_ENCONTRADO();
  return comSessaoEOrigem(req, async (sessao) =>
    respostaDeUsuarios(await removerPapel(db(), sessao.ctx, { tenantId, papelId }, relogioDoSistema)),
  );
}
