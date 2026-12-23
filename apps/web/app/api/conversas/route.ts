// Lista do CHAT: conversas com a equipe no topo, e quantas há na Triagem, que vem à parte. Lida pela tela a cada poucos segundos (A18).
import { contarTriagem, listarConversas, relogioDoSistema } from '@thrust/domain';
import { comSessao } from '../../../lib/api.ts';
import { db } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function GET() {
  return comSessao(async (sessao) => {
    const [conversas, triagem] = await Promise.all([
      listarConversas(db(), sessao.ctx, relogioDoSistema),
      contarTriagem(db(), sessao.ctx, relogioDoSistema),
    ]);
    return Response.json({ conversas, triagem });
  });
}
