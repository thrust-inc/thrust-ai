// Convida uma pessoa para o cliente. O e-mail sai pelo worker.
import { convidarUsuario, relogioDoSistema } from '@thrust/domain';
import { comSessaoEOrigem, ehUuid, NAO_ENCONTRADO, respostaDeUsuarios, texto } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  if (!ehUuid(tenantId)) return NAO_ENCONTRADO();
  return comSessaoEOrigem(req, async (sessao, corpo) =>
    respostaDeUsuarios(
      await convidarUsuario(
        db(),
        sessao.ctx,
        { tenantId, email: texto(corpo.email), nome: texto(corpo.nome), papelId: texto(corpo.papelId) },
        relogioDoSistema,
      ),
    ),
  );
}
