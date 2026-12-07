// Lista do CHAT: conversas com a equipe no topo. Lida pela tela a cada poucos segundos (A18).
import { listarConversas, relogioDoSistema } from '@thrust/domain';
import { comSessao } from '../../../lib/api.ts';
import { db } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function GET() {
  return comSessao(async (sessao) =>
    Response.json({ conversas: await listarConversas(db(), sessao.ctx, relogioDoSistema) }),
  );
}
