// Uma página da Triagem (A48). Lida pela tela a cada poucos segundos, como a lista do CHAT (A18).
import { listarTriagem, relogioDoSistema } from '@thrust/domain';
import { estadosDo, lerFiltro, lerPagina } from '../../(painel)/atendimento/conversas/paginas.ts';
import { comSessao } from '../../../lib/api.ts';
import { db } from '../../../lib/db.ts';

export const dynamic = 'force-dynamic';

export function GET(req: Request) {
  const busca = new URL(req.url).searchParams;
  const pagina = lerPagina(busca.get('pagina'));
  const estados = estadosDo(lerFiltro(busca.get('filtro')));
  return comSessao(async (sessao) =>
    Response.json(await listarTriagem(db(), sessao.ctx, relogioDoSistema, pagina, estados)),
  );
}
