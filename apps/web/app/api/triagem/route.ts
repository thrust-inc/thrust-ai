// Uma página da Triagem (A48). Lida pela tela a cada poucos segundos, como a lista do CHAT (A18).
import { listarTriagem, relogioDoSistema } from '@thrust/domain';
import { lerPagina } from '../../(painel)/atendimento/conversas/paginas.ts';
import { comSessao } from '../../../lib/api.ts';
import { db } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const pagina = lerPagina(new URL(req.url).searchParams.get('pagina'));
  return comSessao(async (sessao) => Response.json(await listarTriagem(db(), sessao.ctx, relogioDoSistema, pagina)));
}
