// O especialista marca a visita pelo painel. No modelo de atendimento em que o agente não agenda,
// ele pergunta o dia e o período e passa a conversa; quem confirma o horário é a equipe. Marcar
// não muda quem está com a conversa: devolver ao agente é outra ação.
import {
  lerRespostas,
  modeloDaConversa,
  montarResumoDaVisita,
  type DefinicaoModelo,
  type ModelosDeAtendimento,
  type ResumoDaVisita,
} from '../atendimento/index.ts';
import type { CtxUsuario, Db, Relogio, Transacao } from '../base/index.ts';
import { travarConversa } from '../fila/index.ts';
import { agendarVisita, alterarVisita, formatarNoFuso, obterJanelaVisitas } from '../visitas/index.ts';
import { exigirPermissao, filtroDeConversa, filtroDeProduto } from './escopo.ts';
import { LEAD, LIMITE_LISTA_PAINEL, nomeDe, type LeadNaLista } from './listas.ts';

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

/** Remarcar e cancelar são do especialista: o agente do modelo que não agenda só passa a conversa. */
export async function alterarVisitaPeloPainel(
  db: Db,
  ctx: CtxUsuario,
  p: { visitaId: string; acao: 'remarcar'; novoHorario: Date } | { visitaId: string; acao: 'cancelar' },
  relogio: Relogio,
): Promise<{ ok: true; status: string; dataHora: string } | ErroMarcarVisita> {
  exigirPermissao(ctx, 'conversas.responder');
  const doProduto = await filtroDeProduto(db, ctx);
  return db.cliente(ctx).$transaction(async (tx) => {
    const visita = await tx.visitas.findFirst({
      where: { id: p.visitaId, ...doProduto },
      select: { leadId: true, conversaId: true },
    });
    if (!visita) return erro('nao_encontrada');
    await travarConversa(tx, visita.conversaId);
    const r = await alterarVisita(tx, { ...p, leadId: visita.leadId, userId: ctx.userId }, relogio);
    if (r.ok) return { ok: true, status: r.status, dataHora: r.dataHora };
    if (r.codigo === 'horario_indisponivel') return erro('horario_indisponivel');
    return erro(r.codigo === 'visita_nao_encontrada' ? 'nao_encontrada' : 'parametro_invalido');
  });
}

export type EsperandoHorario = {
  conversaId: string;
  lead: LeadNaLista;
  produto: string;
  /** Quando o agente passou a conversa para confirmar o horário. */
  passadaEm: Date;
  /** O que o lead respondeu sobre quando pode ir, nos objetivos que a definição aponta. */
  preferencia: string[];
};

/** A resposta como o lead a deu: o rótulo da opção escolhida ou, na resposta livre, o texto. */
const comoRespondeu = (definicao: DefinicaoModelo, chave: string, valor: string) =>
  definicao.objetivos.find((o) => o.chave === chave)?.opcoes.find((o) => o.valor === valor)?.rotulo ?? valor;

/**
 * As conversas que esperam o especialista marcar a visita: estão com a equipe, a última passagem
 * foi a que a definição do modelo aponta como a de agendamento, e o lead ainda não tem visita no
 * produto. Quem espera há mais tempo vem primeiro.
 */
export async function listarEsperandoHorario(
  db: Db,
  ctx: CtxUsuario,
  modelos: ModelosDeAtendimento,
): Promise<EsperandoHorario[]> {
  exigirPermissao(ctx, 'conversas.responder');
  const cliente = db.cliente(ctx);
  const conversas = await cliente.conversas.findMany({
    where: { status: 'com_humano', ...(await filtroDeConversa(db, ctx)) },
    orderBy: { updatedAt: 'desc' },
    take: LIMITE_LISTA_PAINEL,
    select: {
      id: true,
      leadId: true,
      lead: LEAD,
      produtoAtivo: { select: { id: true, nome: true, modeloAtendimento: true } },
      atribuicaoAtiva: {
        select: { anuncio: { select: { produto: { select: { id: true, nome: true, modeloAtendimento: true } } } } },
      },
      respostas: { select: { chave: true, valor: true } },
    },
  });
  if (!conversas.length) return [];
  const passagens = await cliente.eventos.findMany({
    where: { tipo: 'handoff', entidade: 'Conversas', entidadeId: { in: conversas.map((c) => c.id) } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { entidadeId: true, dados: true, createdAt: true },
  });
  const ultima = new Map(passagens.map((e) => [e.entidadeId, e]));
  const comVisita = await cliente.visitas.findMany({
    where: { leadId: { in: conversas.map((c) => c.leadId) }, status: 'agendada' },
    select: { leadId: true, produtoId: true },
  });
  const temVisita = new Set(comVisita.map((v) => `${v.leadId}|${v.produtoId}`));

  return conversas
    .flatMap((c): EsperandoHorario[] => {
      const produto = c.produtoAtivo ?? c.atribuicaoAtiva?.anuncio.produto;
      const definicao = produto?.modeloAtendimento ? modelos.get(produto.modeloAtendimento)?.definicao : undefined;
      const passagem = ultima.get(c.id);
      if (!produto || !definicao?.agendamento || !passagem) return [];
      const motivo = (passagem.dados as { motivo?: unknown } | null)?.motivo;
      if (motivo !== definicao.agendamento.passagem || temVisita.has(`${c.leadId}|${produto.id}`)) return [];
      const respostas = Object.fromEntries(c.respostas.map((r) => [r.chave, r.valor]));
      return [
        {
          conversaId: c.id,
          lead: { id: c.lead.id, nome: nomeDe(c.lead), telefone: c.lead.telefone },
          produto: produto.nome,
          passadaEm: passagem.createdAt,
          preferencia: definicao.agendamento.preferencia.flatMap((chave) =>
            respostas[chave] === undefined ? [] : [comoRespondeu(definicao, chave, respostas[chave])],
          ),
        },
      ];
    })
    .sort((a, b) => a.passadaEm.getTime() - b.passadaEm.getTime());
}

/**
 * O resumo para o corretor de cada visita pedida, pelo id dela. Sai das respostas da conversa da
 * visita, com a definição do modelo do produto. Visita que o tenant não enxerga, ou de produto sem
 * modelo ou sem resumo na definição, fica de fora.
 */
export async function resumosDasVisitas(
  db: Db,
  ctx: CtxUsuario,
  visitaIds: string[],
  modelos: ModelosDeAtendimento,
): Promise<Record<string, ResumoDaVisita>> {
  if (!visitaIds.length) return {};
  const cliente = db.cliente(ctx);
  const visitas = await cliente.visitas.findMany({
    where: { id: { in: visitaIds }, ...(await filtroDeProduto(db, ctx)) },
    select: { id: true, conversaId: true, produtoId: true },
  });
  const resumos: Record<string, ResumoDaVisita> = {};
  for (const visita of visitas) {
    const conduzido = await modeloDaConversa(cliente, visita.conversaId, modelos);
    if (!conduzido || conduzido.produtoId !== visita.produtoId) continue;
    const resumo = montarResumoDaVisita(conduzido.modelo.definicao, await lerRespostas(cliente, visita.conversaId));
    if (resumo) resumos[visita.id] = resumo;
  }
  return resumos;
}
