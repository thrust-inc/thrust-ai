// O painel do lead no CHAT: o que ele contou, a qualificação em cada produto e a visita marcada.
// O lead é visto pela conversa, com o mesmo acesso dela; a qualificação e a visita, só nos produtos
// do tenant. Os campos em branco vêm nulos e a tela não os mostra.
import type { CtxUsuario, Db } from '../base/index.ts';
import type {
  Finalidade,
  FormaPagamento,
  NivelIntencao,
  OrigemQualificacao,
  StatusQualificacao,
  UsoImovel,
} from '../generated/prisma/enums.ts';
import { filtroDeConversa, filtroDeProduto } from './escopo.ts';

export type DadosDoLead = {
  finalidade: Finalidade | null;
  usoPretendido: UsoImovel | null;
  paraQuem: string | null;
  motivacao: string | null;
  situacaoMoradia: string | null;
  regioes: string[];
  renda: number | null;
  /** Faixa informada em salários mínimos. */
  rendaMinSm: number | null;
  rendaMaxSm: number | null;
  /** O lead preferiu não informar a renda. */
  rendaRecusada: boolean;
  parcela: number | null;
  prazoMeses: number | null;
  formaPagamento: FormaPagamento | null;
  fgtsOuEntrada: string | null;
  quemDecideJunto: string | null;
  financiamento: string | null;
  possuiImovel: boolean | null;
};

export type QualificacaoNoPainel = {
  id: string;
  produto: string;
  status: StatusQualificacao;
  motivoDesqualificacao: string | null;
  persona: string | null;
  nivelIntencao: NivelIntencao | null;
  /** O nome da tipologia de interesse, ou o código, se ela saiu do catálogo. */
  tipologia: string | null;
  resumo: string | null;
  valoriza: string | null;
  objecoes: string[];
  pontosVerificar: string[];
  abordagemSugerida: string | null;
  requisitosSemContorno: string[];
  /** A renda foi recusada, e o enquadramento ainda depende dela (A21). */
  enquadramentoAConfirmar: boolean;
  origem: OrigemQualificacao;
  atualizadaEm: Date;
};

export type VisitaNoPainel = { id: string; produto: string; dataHora: Date; fusoHorario: string };

export type LeadDaConversa = {
  dados: DadosDoLead | null;
  qualificacoes: QualificacaoNoPainel[];
  /** As visitas agendadas, da mais próxima para a mais distante. */
  visitas: VisitaNoPainel[];
};

const numero = (d: { toNumber(): number } | null) => (d === null ? null : d.toNumber());
const textos = (j: unknown) => (Array.isArray(j) ? j.filter((t): t is string => typeof t === 'string') : []);

/** O lead da conversa. Fora do que o tenant enxerga, devolve null. */
export async function obterLeadDaConversa(db: Db, ctx: CtxUsuario, conversaId: string): Promise<LeadDaConversa | null> {
  const [daConversa, doProduto] = await Promise.all([filtroDeConversa(db, ctx), filtroDeProduto(db, ctx)]);
  const cliente = db.cliente(ctx);
  const conversa = await cliente.conversas.findFirst({
    where: { id: conversaId, ...daConversa },
    select: { leadId: true },
  });
  if (!conversa) return null;
  const { leadId } = conversa;

  const [dados, qualificacoes, visitas] = await Promise.all([
    cliente.dadosLead.findUnique({ where: { leadId } }),
    cliente.qualificacoes.findMany({
      where: { leadId, ...doProduto },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      include: { produto: { select: { nome: true } }, perfilComprador: { select: { nome: true } } },
    }),
    cliente.visitas.findMany({
      where: { leadId, status: 'agendada', ...doProduto },
      orderBy: [{ dataHora: 'asc' }, { id: 'asc' }],
      select: { id: true, dataHora: true, produto: { select: { nome: true, fusoHorario: true } } },
    }),
  ]);

  const codigos = qualificacoes.flatMap((q) =>
    q.tipologiaInteresse ? [{ produtoId: q.produtoId, codigo: q.tipologiaInteresse }] : [],
  );
  const tipologias = codigos.length
    ? await cliente.tipologias.findMany({
        where: { OR: codigos },
        select: { produtoId: true, codigo: true, nome: true },
      })
    : [];
  const nomeDaTipologia = (produtoId: string, codigo: string | null) =>
    codigo === null ? null : (tipologias.find((t) => t.produtoId === produtoId && t.codigo === codigo)?.nome ?? codigo);

  return {
    dados: dados && {
      finalidade: dados.finalidade,
      usoPretendido: dados.usoPretendido,
      paraQuem: dados.paraQuem,
      motivacao: dados.motivacao,
      situacaoMoradia: dados.situacaoMoradia,
      regioes: dados.regioes,
      renda: numero(dados.renda),
      rendaMinSm: numero(dados.rendaMinSm),
      rendaMaxSm: numero(dados.rendaMaxSm),
      rendaRecusada: dados.rendaRecusada,
      parcela: numero(dados.parcela),
      prazoMeses: dados.prazoMeses,
      formaPagamento: dados.formaPagamento,
      fgtsOuEntrada: dados.fgtsOuEntrada,
      quemDecideJunto: dados.quemDecideJunto,
      financiamento: dados.financiamento,
      possuiImovel: dados.possuiImovel,
    },
    qualificacoes: qualificacoes.map((q) => ({
      id: q.id,
      produto: q.produto.nome,
      status: q.status,
      motivoDesqualificacao: q.motivoDesqualificacao,
      persona: q.perfilComprador?.nome ?? null,
      nivelIntencao: q.nivelIntencao,
      tipologia: nomeDaTipologia(q.produtoId, q.tipologiaInteresse),
      resumo: q.resumo,
      valoriza: q.valoriza,
      objecoes: textos(q.objecoes),
      pontosVerificar: q.pontosVerificar,
      abordagemSugerida: q.abordagemSugerida,
      requisitosSemContorno: q.requisitosSemContorno,
      enquadramentoAConfirmar: q.enquadramentoAConfirmar,
      origem: q.origem,
      atualizadaEm: q.updatedAt,
    })),
    visitas: visitas.map((v) => ({
      id: v.id,
      produto: v.produto.nome,
      dataHora: v.dataHora,
      fusoHorario: v.produto.fusoHorario,
    })),
  };
}
