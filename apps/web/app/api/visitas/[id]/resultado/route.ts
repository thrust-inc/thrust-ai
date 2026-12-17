// A equipe diz como foi a visita. O corpo traz o resultado e, se houve visita, a impressão do lead.
import { registrarResultadoDaEquipe, relogioDoSistema, type ResultadoDaEquipe } from '@thrust/domain';
import { comSessaoEOrigem, ehUuid, NAO_ENCONTRADA, respostaDoChat } from '../../../../../lib/api.ts';
import { db } from '../../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

const RESULTADOS: unknown[] = ['realizada', 'nao_compareceu', 'cancelada'] satisfies ResultadoDaEquipe['resultado'][];
const IMPRESSOES: unknown[] = [undefined, 'positiva', 'duvida', 'negativa'] satisfies ResultadoDaEquipe['impressao'][];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehUuid(id)) return NAO_ENCONTRADA();
  return comSessaoEOrigem(req, async (sessao, { resultado, impressao }) => {
    if (!RESULTADOS.includes(resultado) || !IMPRESSOES.includes(impressao)) {
      return Response.json({ erro: 'parametro_invalido' }, { status: 400 });
    }
    const p = { visitaId: id, resultado, impressao } as ResultadoDaEquipe;
    return respostaDoChat(await registrarResultadoDaEquipe(db(), sessao.ctx, p, relogioDoSistema));
  });
}
