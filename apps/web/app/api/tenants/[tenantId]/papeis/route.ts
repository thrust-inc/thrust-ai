// Cria um papel no cliente, com as permissões marcadas.
import { criarPapel, relogioDoSistema } from '@thrust/domain';
import { comSessaoEOrigem, ehUuid, NAO_ENCONTRADO, respostaDeUsuarios, texto } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  if (!ehUuid(tenantId)) return NAO_ENCONTRADO();
  return comSessaoEOrigem(req, async (sessao, corpo) =>
    respostaDeUsuarios(
      await criarPapel(
        db(),
        sessao.ctx,
        { tenantId, nome: texto(corpo.nome), permissoes: corpo.permissoes as string[] },
        relogioDoSistema,
      ),
    ),
  );
}
