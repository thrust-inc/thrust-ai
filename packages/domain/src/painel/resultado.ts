// A equipe diz como foi a visita, pela aba Visitas. O relato do lead continua valendo mais: se ele
// já contou, o dela fica gravado, e o status da visita não muda.
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import { travarConversa } from '../fila/index.ts';
import type { Impressao, StatusVisita } from '../generated/prisma/enums.ts';
import { registrarResultadoVisita } from '../visitas/index.ts';
import type { ErroChat } from './chat.ts';
import { exigirPermissao, filtroDeProduto } from './escopo.ts';

export type ResultadoDaEquipe = {
  visitaId: string;
  resultado: 'realizada' | 'nao_compareceu' | 'cancelada';
  impressao?: Impressao;
};

export async function registrarResultadoDaEquipe(
  db: Db,
  ctx: CtxUsuario,
  p: ResultadoDaEquipe,
  relogio: Relogio,
): Promise<{ ok: true; status: StatusVisita } | ErroChat> {
  exigirPermissao(ctx, 'conversas.responder');
  const doProduto = await filtroDeProduto(db, ctx);
  return db.cliente(ctx).$transaction(async (tx) => {
    const visita = await tx.visitas.findFirst({
      where: { id: p.visitaId, ...doProduto },
      select: { leadId: true, conversaId: true },
    });
    if (!visita) return { ok: false, codigo: 'nao_encontrada' };
    await travarConversa(tx, visita.conversaId);
    const r = await registrarResultadoVisita(tx, { ...p, leadId: visita.leadId, relatadoPor: ctx.userId }, relogio);
    if (r.ok) return r;
    return { ok: false, codigo: r.codigo === 'parametro_invalido' ? 'parametro_invalido' : 'estado_invalido' };
  });
}
