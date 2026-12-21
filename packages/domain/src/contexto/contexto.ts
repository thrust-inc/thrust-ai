// Contexto do turno (A14): o bloco estruturado que o agente recebe a cada turno, junto com as
// últimas mensagens. Data e hora no fuso do produto ativo, perfil, produto (só o que é proativo e
// tem texto, mais os temas), as personas do produto, a persona e o gancho do anúncio, a persona que
// o agente definiu para o lead (A31), dados e qualificações do lead e visitas.
// O enquadramento (A21) não entra: ele é da ficha do especialista.
// Quando uma persona tem instrução sobre uma política, a política vem junto, mesmo reativa ou sem
// resposta (A26): o núcleo manda seguir a política, e o modelo precisa ver as duas.
import type { Cliente, Transacao } from '../base/index.ts';
import {
  consultarProduto,
  resolverAnuncio,
  type AnuncioResolvido,
  type FaixaRenda,
  type ItemProduto,
  type RequisitoQualificacao,
} from '../catalogo/index.ts';
import {
  avaliarCompatibilidade,
  paraCompatibilidade,
  produtoParaCompatibilidade,
  salarioMinimoEm,
} from '../qualificacao/index.ts';
import { calcularPerfil, formatarNoFuso, type PerfilDoTurno } from '../visitas/index.ts';

const FUSO_PADRAO = 'America/Sao_Paulo';

export interface ContextoTurno {
  agora: { data: string; hora: string; diaSemana: string; fuso: string };
  /**
   * Por que o turno roda. Fora de mensagem_lead, o lead não escreveu: é a Thrust que inicia, por
   * um nudge de conversa parada ou por um envio da visita (confirmação, lembrete ou verificação).
   */
  motivoDoTurno: { tipo: MotivoDoTurno; visitaId?: string };
  /** Categorias que a Moderation marcou nas mensagens do lead deste turno. Só vem quando há alguma. */
  moderacao?: string[];
  /**
   * O que o lead já disse no portão de triagem, antes de o agente entrar (A46). Só vem na conversa que
   * passou por ele, e o que o lead não respondeu vem vazio.
   */
  triagem?: {
    nomePreferido: string | null;
    pergunta: string | null;
    resposta: string | null;
    motivoDaAbertura: string;
  };
  perfil: PerfilDoTurno['perfil'];
  visitaEmFoco: { id: string; produto: string; dataHora: string } | null;
  /** O nome do perfil do WhatsApp não entra: pode ser um apelido ou o nome de uma loja. */
  lead: { nomeCompleto: string | null; dados: Record<string, unknown> };
  produtoAtivo:
    | (NonNullable<Awaited<ReturnType<typeof resumo>>> & {
        id: string;
        faixasRenda: { codigo: string; rotulo: string }[];
      })
    | null;
  /** As personas ativas do produto ativo, com a padrão. */
  personas: AnuncioResolvido['personas'];
  /** Quem a campanha mirava: um dado sobre a origem do lead. */
  personaDoAnuncio: string | null;
  /** A persona que o agente definiu para o lead no produto ativo. Vazia enquanto ele não define. */
  personaDoLead: string | null;
  gancho: string | null;
  anuncio: AnuncioResolvido['anuncio'];
  qualificacoes: {
    produtoId: string;
    produto: string;
    status: string;
    camposFaltando: string[];
    requisitoNaoAtendido: string | null;
    /** O requisito que não bate ainda aceita contorno (A36). */
    requisitoContornavel: boolean;
    /** Últimos sinais marcados; ficam quando a marcação sai. */
    sinaisInteresse: string[];
    marcado: boolean;
    saidaMarcacao: 'curiosidade' | 'compatibilidade' | null;
  }[];
  visitas: { id: string; produto: string; dataHora: string; status: string }[];
}

export async function resumo(db: Cliente | Transacao, produtoId: string, politicasDasPersonas: string[]) {
  const r = await consultarProduto(db, { produtoId });
  if (!r.ok || r.tipo !== 'resumo') return null;
  const comTexto = (i: ItemProduto) => i.resposta !== null || i.detalhes !== undefined;
  const itens = r.itens.filter(comTexto);
  for (const tema of politicasDasPersonas) {
    if (itens.some((i) => i.tipo === 'politica' && i.tema === tema)) continue;
    const doTema = await consultarProduto(db, { produtoId, tema });
    if (doTema.ok && doTema.tipo === 'tema') itens.push(...doTema.itens.filter((i) => i.tipo === 'politica'));
  }
  return { ...r.produto, itens, temas: r.temas, reservado: r.reservado };
}

const CAMPOS_DADOS = [
  'finalidade',
  'usoPretendido',
  'paraQuem',
  'motivacao',
  'situacaoMoradia',
  'regioes',
  'renda',
  'rendaMinSm',
  'rendaMaxSm',
  'rendaRecusada',
  'parcela',
  'prazoMeses',
  'formaPagamento',
  'fgtsOuEntrada',
  'quemDecideJunto',
  'financiamento',
  'possuiImovel',
] as const;

export type MotivoDoTurno = 'mensagem_lead' | 'nudge' | 'confirmacao' | 'lembrete' | 'verificacao';

export async function montarContextoTurno(
  db: Cliente | Transacao,
  conversaId: string,
  agora: Date,
  turn?: { trigger: MotivoDoTurno; visitaId: string | null },
): Promise<{ contexto: ContextoTurno; perfil: PerfilDoTurno; leadId: string; produtoAtivoId: string | null }> {
  const conversa = await db.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    include: { lead: { include: { dadosLead: true } } },
  });
  const anuncio = await resolverAnuncio(db, conversaId);
  const produtoAtivoId = anuncio.produto?.id ?? null;
  const produto = produtoAtivoId ? await db.produtos.findUniqueOrThrow({ where: { id: produtoAtivoId } }) : null;
  const fuso = produto?.fusoHorario ?? FUSO_PADRAO;
  const perfil = await calcularPerfil(db, conversaId, agora);
  const sm = salarioMinimoEm(agora);

  const d = conversa.lead.dadosLead;
  const dados: Record<string, unknown> = {};
  for (const campo of CAMPOS_DADOS) {
    const v = d?.[campo];
    if (v === null || v === undefined || v === false || (Array.isArray(v) && !v.length)) continue;
    dados[campo] = typeof v === 'object' && !Array.isArray(v) ? Number(v) : v;
  }

  const qualificacoes = await db.qualificacoes.findMany({
    where: { leadId: conversa.leadId },
    include: { produto: { select: { nome: true } }, perfilComprador: { select: { codigo: true, status: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const dadosCompat = paraCompatibilidade(d, sm);
  const qualifs: ContextoTurno['qualificacoes'] = [];
  for (const q of qualificacoes) {
    const c = avaliarCompatibilidade(
      dadosCompat,
      await produtoParaCompatibilidade(db, q.produtoId),
      sm,
      q.requisitosSemContorno as RequisitoQualificacao[],
    );
    qualifs.push({
      produtoId: q.produtoId,
      produto: q.produto.nome,
      status: q.status,
      camposFaltando: c.camposFaltando,
      requisitoNaoAtendido: c.requisitoNaoAtendido,
      requisitoContornavel: c.contornavel,
      sinaisInteresse: q.sinaisInteresse,
      marcado: q.dataMarcacaoInteresse !== null,
      saidaMarcacao: q.saidaMarcacao,
    });
  }

  const visitas = await db.visitas.findMany({
    where: { conversaId, status: { not: 'cancelada' } },
    include: { produto: { select: { nome: true, fusoHorario: true } } },
    orderBy: { dataHora: 'desc' },
    take: 5,
  });
  const visitasCtx = visitas.map((v) => ({
    id: v.id,
    produto: v.produto.nome,
    dataHora: formatarNoFuso(v.dataHora, v.produto.fusoHorario).iso,
    status: v.status,
  }));
  const foco = perfil.visitaEmFoco ? visitasCtx.find((v) => v.id === perfil.visitaEmFoco!.id) : undefined;

  const politicasDasPersonas = [
    ...new Set(anuncio.personas.flatMap((p) => Object.keys(p.instrucoesPorPolitica)).filter((t) => t !== 'geral')),
  ];
  const resumoProduto = produtoAtivoId ? await resumo(db, produtoAtivoId, politicasDasPersonas) : null;
  const definida = qualificacoes.find((q) => q.produtoId === produtoAtivoId)?.perfilComprador;
  const f = formatarNoFuso(agora, fuso);
  return {
    contexto: {
      agora: { data: f.data, hora: f.hora, diaSemana: f.diaSemana, fuso },
      motivoDoTurno: {
        tipo: turn?.trigger ?? 'mensagem_lead',
        ...(turn?.visitaId ? { visitaId: turn.visitaId } : {}),
      },
      ...(conversa.motivoAberturaPortao
        ? {
            triagem: {
              nomePreferido: conversa.lead.nomePreferido,
              pergunta: conversa.perguntaPortao,
              resposta: conversa.respostaPortao,
              motivoDaAbertura: conversa.motivoAberturaPortao,
            },
          }
        : {}),
      perfil: perfil.perfil,
      visitaEmFoco: foco ? { id: foco.id, produto: foco.produto, dataHora: foco.dataHora } : null,
      lead: { nomeCompleto: conversa.lead.nomeCompleto, dados },
      produtoAtivo:
        resumoProduto && produto
          ? {
              id: produto.id,
              ...resumoProduto,
              faixasRenda: ((produto.faixasRenda ?? []) as unknown as FaixaRenda[]).map((x) => ({
                codigo: x.codigo,
                rotulo: x.rotuloCliente,
              })),
            }
          : null,
      personas: anuncio.personas,
      personaDoAnuncio: anuncio.personaDoAnuncio,
      personaDoLead: definida?.status === 'ativa' ? definida.codigo : null,
      gancho: anuncio.gancho,
      anuncio: anuncio.anuncio,
      qualificacoes: qualifs,
      visitas: visitasCtx,
    },
    perfil,
    leadId: conversa.leadId,
    produtoAtivoId,
  };
}
