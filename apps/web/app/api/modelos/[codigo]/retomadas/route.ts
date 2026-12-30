// As retomadas de um modelo de atendimento: a tela manda a lista inteira, e ela troca a anterior.
import { relogioDoSistema, salvarRetomadas } from '@thrust/domain';
import { comSessaoEOrigem, respostaDasRetomadas } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';
import { modelos } from '../../../../../lib/modelos.ts';

export const dynamic = 'force-dynamic';

export async function PUT(req: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  return comSessaoEOrigem(req, async (sessao, { retomadas }) =>
    respostaDasRetomadas(await salvarRetomadas(db(), sessao.ctx, codigo, retomadas, modelos(), relogioDoSistema)),
  );
}
