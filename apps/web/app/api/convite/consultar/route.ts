// A página do convite pergunta de quem é o convite antes de pedir a senha. O token vem no
// corpo, nunca na URL, e a consulta não o gasta.
import { consultarConvite, relogioDoSistema } from '@thrust/domain';
import { LIMITE_CONSULTAR, responder, rotaDoConvite } from '../../../../lib/convite.ts';
import { db } from '../../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function POST(req: Request) {
  return rotaDoConvite(req, LIMITE_CONSULTAR, async (corpo) => {
    const r = await consultarConvite(db(), corpo.token, relogioDoSistema);
    return r.ok ? responder(r) : responder({ erro: r.codigo }, 400);
  });
}
