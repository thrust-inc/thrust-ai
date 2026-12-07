// Contador de avisos não vistos, lido pela navegação do painel a cada poucos segundos (A18).
import { contarAvisosNaoVistos } from '@thrust/domain';
import { comSessao } from '../../../lib/api.ts';
import { db } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function GET() {
  return comSessao(async (sessao) => Response.json(await contarAvisosNaoVistos(db(), sessao.ctx)));
}
