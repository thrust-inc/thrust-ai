// Indicadores do topo do Atendimento, lidos pelos cards a cada 15 s.
import { indicadoresDoAtendimento, relogioDoSistema } from '@thrust/domain';
import { comSessao } from '../../../lib/api.ts';
import { db } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function GET() {
  return comSessao(async (sessao) => Response.json(await indicadoresDoAtendimento(db(), sessao.ctx, relogioDoSistema)));
}
