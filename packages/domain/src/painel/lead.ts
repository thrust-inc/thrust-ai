// O painel do lead no CHAT: com quem a conversa está e por quê, o que ele respondeu ao modelo de
// atendimento e a visita marcada. O lead é visto pela conversa, com o mesmo acesso dela; a
// qualificação e a visita, só nos produtos do tenant. Os dados e a qualificação detalhada são de
// antes dos modelos de atendimento: vêm para o lead antigo, e a tela só mostra o que está preenchido.
import { lerRespostas, modeloDaConversa, type ModelosDeAtendimento } from '../atendimento/index.ts';
import type { CtxUsuario, Db } from '../base/index.ts';
import type {
  Finalidade,
  FormaPagamento,
  NivelIntencao,
  OrigemQualificacao,
  StatusConversa,
  StatusQualificacao,
  UsoImovel,
} from '../generated/prisma/enums.ts';
import { filtroDeConversa, filtroDeProduto } from './escopo.ts';
import { passagensDasConversas, tenantDoFiltro, type PassagemNoPainel } from './passagem.ts';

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

/** O que o lead respondeu ao modelo de atendimento do produto da conversa. */
export type RespostasNoPainel = {
  produto: string;
  /** Na ordem da definição. A resposta é o rótulo da opção escolhida ou, na livre, o que ele disse. */
  itens: { chave: string; titulo: string; resposta: string }[];
  /** Quantos objetivos o lead respondeu, e quantos a definição tem. */
  respondidos: number;
  objetivos: number;
  /** O resultado do último formulário que o lead mandou, como veio do catálogo do produto. */
  formulario: string | null;
};

export type LeadDaConversa = {
  /** Com quem a conversa está, se o lead está qualificado em algum produto e a última passagem. */
  situacao: { status: StatusConversa; qualificado: boolean; passagem: PassagemNoPainel | null };
  /** Nulo na conversa sem produto, de produto sem modelo de atendimento ou de produto de outro tenant. */
  respostas: RespostasNoPainel | null;
  dados: DadosDoLead | null;
  qualificacoes: QualificacaoNoPainel[];
  /** As visitas agendadas, da mais próxima para a mais distante. */
  visitas: VisitaNoPainel[];
};

const numero = (d: { toNumber(): number } | null) => (d === null ? null : d.toNumber());
const textos = (j: unknown) => (Array.isArray(j) ? j.filter((t): t is string => typeof t === 'string') : []);

/** O lead da conversa. Fora do que o tenant enxerga, devolve null. */
export async function obterLeadDaConversa(
  db: Db,
  ctx: CtxUsuario,
  conversaId: string,
  modelos: ModelosDeAtendimento,
): Promise<LeadDaConversa | null> {
  const [daConversa, doProduto] = await Promise.all([filtroDeConversa(db, ctx), filtroDeProduto(db, ctx)]);
  const cliente = db.cliente(ctx);
  const conversa = await cliente.conversas.findFirst({
    where: { id: conversaId, ...daConversa },
    select: { leadId: true, status: true },
  });
  if (!conversa) return null;
  const { leadId } = conversa;
  const [passagens, respostas] = await Promise.all([
    passagensDasConversas(cliente, [conversaId], modelos, tenantDoFiltro(doProduto)),
    respostasDaConversa(cliente, conversaId, modelos, tenantDoFiltro(doProduto)),
  ]);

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
    situacao: {
      status: conversa.status,
      qualificado: qualificacoes.some((q) => q.status === 'qualificado'),
      passagem: passagens.get(conversaId) ?? null,
    },
    respostas,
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

async function respostasDaConversa(
  cliente: ReturnType<Db['cliente']>,
  conversaId: string,
  modelos: ModelosDeAtendimento,
  soDoTenant: string | null,
): Promise<RespostasNoPainel | null> {
  const conduzido = await modeloDaConversa(cliente, conversaId, modelos);
  if (!conduzido) return null;
  const { definicao } = conduzido.modelo;
  const [dadas, produto, formulario] = await Promise.all([
    lerRespostas(cliente, conversaId),
    cliente.produtos.findUniqueOrThrow({
      where: { id: conduzido.produtoId },
      select: { nome: true, tenantId: true },
    }),
    cliente.mensagens.findFirst({
      where: { conversaId, formulario: { not: null } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { formulario: true },
    }),
  ]);
  // O acesso é ao lead: o que ele respondeu sobre o produto de outro tenant não é deste.
  if (soDoTenant && produto.tenantId !== soDoTenant) return null;
  const itens = definicao.objetivos.flatMap((o) => {
    const valor = dadas[o.chave];
    if (valor === undefined) return [];
    return [{ chave: o.chave, titulo: o.titulo, resposta: o.opcoes.find((x) => x.valor === valor)?.rotulo ?? valor }];
  });
  const respondidos = itens.length;
  // O que o formulário anotou fora dos objetivos aparece com o rótulo que o resumo da visita lhe dá.
  for (const campo of definicao.resumoDaVisita?.campos ?? []) {
    const valor = dadas[campo.chave];
    if (valor === undefined || itens.some((i) => i.chave === campo.chave)) continue;
    itens.push({ chave: campo.chave, titulo: campo.rotulo, resposta: valor });
  }
  return {
    produto: produto.nome,
    itens,
    respondidos,
    objetivos: definicao.objetivos.length,
    // Gravado como "codigo:resultado".
    formulario: formulario?.formulario?.split(':').slice(1).join(':') || null,
  };
}
