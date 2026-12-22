// O especialista marca a visita pelo painel. No modelo de atendimento em que o agente não agenda,
// ele pergunta o dia e o período e passa a conversa; quem confirma o horário é a equipe. Marcar
// não muda quem está com a conversa: devolver ao agente é outra ação.
import type { CtxUsuario, Db, Relogio, Transacao } from '../base/index.ts';
import { travarConversa } from '../fila/index.ts';
import { agendarVisita, formatarNoFuso, obterJanelaVisitas } from '../visitas/index.ts';
import { exigirPermissao, filtroDeConversa } from './escopo.ts';

export type ErroMarcarVisita = {
  ok: false;
  /** sem_produto: a conversa não tem produto, ou ele não está ativo. */
  codigo: 'nao_encontrada' | 'sem_produto' | 'ja_tem_visita' | 'horario_indisponivel' | 'parametro_invalido';
};
const erro = (codigo: ErroMarcarVisita['codigo']): ErroMarcarVisita => ({ ok: false, codigo });

export type HorariosParaVisita = {
  ok: true;
  produto: string;
  fuso: string;
  /** Horários livres, em ISO 8601 com o deslocamento do fuso do produto. */
  dias: { data: string; diaSemana: string; horarios: string[] }[];
  /** A visita que o lead já tem neste produto: com ela, não se marca outra. */
  visitaMarcada: { id: string; dataHora: string } | null;
};

/** A conversa que o tenant enxerga, com o produto dela: o que o lead escolheu ou o do anúncio. */
async function conversaComProduto(tx: Transacao, filtro: object, conversaId: string) {
  const conversa = await tx.conversas.findFirst({
    where: { id: conversaId, ...filtro },
    select: {
      id: true,
      leadId: true,
      produtoAtivoId: true,
      atribuicaoAtiva: { select: { anuncio: { select: { produtoId: true } } } },
    },
  });
  if (!conversa) return null;
  const produtoId = conversa.produtoAtivoId ?? conversa.atribuicaoAtiva?.anuncio.produtoId ?? null;
  const produto = produtoId
    ? await tx.produtos.findFirst({
        where: { id: produtoId, status: 'ativo' },
        select: { id: true, nome: true, fusoHorario: true },
      })
    : null;
  return { id: conversa.id, leadId: conversa.leadId, produto };
}

const visitaDoLead = (tx: Transacao, leadId: string, produtoId: string) =>
  tx.visitas.findFirst({
    where: { leadId, produtoId, status: 'agendada' },
    select: { id: true, dataHora: true },
  });

/** Os horários em que o produto da conversa recebe visita, para o especialista escolher. */
export async function horariosParaVisita(
  db: Db,
  ctx: CtxUsuario,
  conversaId: string,
  relogio: Relogio,
): Promise<HorariosParaVisita | ErroMarcarVisita> {
  exigirPermissao(ctx, 'conversas.responder');
  const filtro = await filtroDeConversa(db, ctx);
  return db.cliente(ctx).$transaction(async (tx) => {
    const conversa = await conversaComProduto(tx, filtro, conversaId);
    if (!conversa) return erro('nao_encontrada');
    const { produto } = conversa;
    if (!produto) return erro('sem_produto');
    const janela = await obterJanelaVisitas(tx, produto.id, relogio);
    if (!janela.ok) return erro('sem_produto');
    const marcada = await visitaDoLead(tx, conversa.leadId, produto.id);
    return {
      ok: true,
      produto: produto.nome,
      fuso: janela.fuso,
      dias: janela.dias,
      visitaMarcada: marcada && { id: marcada.id, dataHora: formatarNoFuso(marcada.dataHora, produto.fusoHorario).iso },
    };
  });
}

export async function marcarVisitaPeloPainel(
  db: Db,
  ctx: CtxUsuario,
  p: { conversaId: string; horario: Date },
  relogio: Relogio,
): Promise<{ ok: true; visitaId: string; dataHora: string } | ErroMarcarVisita> {
  exigirPermissao(ctx, 'conversas.responder');
  if (Number.isNaN(p.horario.getTime())) return erro('parametro_invalido');
  const filtro = await filtroDeConversa(db, ctx);
  return db.cliente(ctx).$transaction(async (tx) => {
    await travarConversa(tx, p.conversaId);
    const conversa = await conversaComProduto(tx, filtro, p.conversaId);
    if (!conversa) return erro('nao_encontrada');
    if (!conversa.produto) return erro('sem_produto');
    if (await visitaDoLead(tx, conversa.leadId, conversa.produto.id)) return erro('ja_tem_visita');
    const r = await agendarVisita(
      tx,
      {
        leadId: conversa.leadId,
        conversaId: conversa.id,
        produtoId: conversa.produto.id,
        horario: p.horario,
        agendadaPor: ctx.userId,
      },
      relogio,
    );
    if (r.ok) return { ok: true, visitaId: r.visitaId, dataHora: r.dataHora };
    return erro(r.codigo === 'horario_indisponivel' ? 'horario_indisponivel' : 'parametro_invalido');
  });
}
