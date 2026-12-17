// Listas do painel na etapa 5 (B5, B6): visitas e leads qualificados, para o repasse à
// incorporadora, e os leads marcados para indicação (A37). Só leitura.
import { FINALIDADE } from '../agendador/index.ts';
import type { CtxUsuario, Db } from '../base/index.ts';
import type { NivelIntencao, StatusVisita } from '../generated/prisma/enums.ts';
import { MOTIVOS_INDICACAO, type MotivoIndicacao } from '../indicacao/index.ts';
import { exigirPermissao, filtroDeProduto } from './escopo.ts';

/**
 * Como o lead aparece nas listas: o nome completo, se ele já deu, ou como pediu para ser chamado no
 * portão (A46), ou o nome do perfil.
 */
export type LeadNaLista = { id: string; nome: string | null; telefone: string | null };

export const LEAD = {
  select: { id: true, nomeCompleto: true, nomePreferido: true, nomePerfil: true, telefone: true },
} as const;
type Nomes = { nomeCompleto: string | null; nomePreferido: string | null; nomePerfil: string | null };
export const nomeDe = (l: Nomes) => l.nomeCompleto ?? l.nomePreferido ?? l.nomePerfil;

function leadNaLista(l: Nomes & { id: string; telefone: string | null }): LeadNaLista {
  return { id: l.id, nome: nomeDe(l), telefone: l.telefone };
}

/**
 * Em que pé está a confirmação, que sai 24 h antes. O lead responde em texto livre, então "respondeu"
 * diz só que ele escreveu depois dela, e não que vai. A visita marcada com menos de 24 h não tem envio.
 */
export type EstadoConfirmacao = 'a_enviar' | 'sem_resposta' | 'respondeu' | 'nao_enviada';

export type VisitaNaLista = {
  id: string;
  conversaId: string;
  lead: LeadNaLista;
  produto: string;
  /** Fuso do produto, para a tela mostrar a hora da visita como o lead a combinou. */
  fusoHorario: string;
  dataHora: Date;
  status: StatusVisita;
  /** Tem aviso de visita nova que ninguém abriu ainda. */
  nova: boolean;
  /** Outras visitas agendadas no mesmo produto e horário: acima de zero, é a "2ª visita neste horário". */
  outrasNoMesmoHorario: number;
  agendadaEm: Date;
  confirmacao: EstadoConfirmacao;
  /** O que o agente anotou sobre o lead neste produto, para quem vai receber. */
  resumo: string | null;
  pontosVerificar: string[];
};

/** Por quanto tempo a visita que passou fica à espera de alguém dizer como foi. */
export const PRAZO_RESULTADO_MS = 14 * 24 * 3600_000;

/** A visita passou, e nem o lead nem a equipe disse como foi. */
export function precisaDeResultado(v: { status: StatusVisita; dataHora: Date }, agora: Date): boolean {
  const passou = agora.getTime() - v.dataHora.getTime();
  return (v.status === 'agendada' || v.status === 'sem_resultado') && passou > 0 && passou <= PRAZO_RESULTADO_MS;
}

/**
 * A marca do envio não prova que ele saiu: ela também é preenchida quando a hora já tinha passado.
 * O Agendador grava a marca e o Turn, ou a mensagem do template, com a mesma hora.
 */
function estadoDaConfirmacao(v: {
  dataEnvioConfirmacao: Date | null;
  turns: { createdAt: Date }[];
  conversa: { dataUltimaEntrada: Date | null; mensagens: { createdAt: Date }[] };
}): EstadoConfirmacao {
  const marca = v.dataEnvioConfirmacao;
  if (!marca) return 'a_enviar';
  const saiu = [...v.turns, ...v.conversa.mensagens].some((e) => e.createdAt.getTime() === marca.getTime());
  if (!saiu) return 'nao_enviada';
  return v.conversa.dataUltimaEntrada && v.conversa.dataUltimaEntrada > marca ? 'respondeu' : 'sem_resposta';
}

/** Quantas visitas o painel lista de uma vez. A paginação entra com o DASH, na etapa 6. */
export const LIMITE_LISTA_PAINEL = 200;

/** Visitas novas primeiro; depois, as demais pela data da visita. */
export async function listarVisitas(db: Db, ctx: CtxUsuario): Promise<VisitaNaLista[]> {
  const cliente = db.cliente(ctx);
  const visitas = await cliente.visitas.findMany({
    where: await filtroDeProduto(db, ctx),
    // Acima do limite, ficam de fora as mais antigas, e não as próximas.
    orderBy: [{ dataHora: 'desc' }, { id: 'desc' }],
    take: LIMITE_LISTA_PAINEL,
    select: {
      id: true,
      conversaId: true,
      produtoId: true,
      dataHora: true,
      status: true,
      createdAt: true,
      dataEnvioConfirmacao: true,
      turns: { where: { trigger: 'confirmacao', status: { not: 'falhou' } }, select: { createdAt: true } },
      conversa: {
        select: {
          dataUltimaEntrada: true,
          mensagens: {
            where: { template: { finalidade: FINALIDADE.confirmacao }, status: { not: 'falhou' } },
            select: { createdAt: true },
          },
        },
      },
      lead: {
        select: {
          ...LEAD.select,
          qualificacoes: { select: { produtoId: true, resumo: true, pontosVerificar: true } },
        },
      },
      produto: { select: { nome: true, fusoHorario: true } },
      notificacoes: {
        where: { tenantId: ctx.tenantId, tipo: 'visita_nova', vistaEm: null },
        select: { id: true },
        take: 1,
      },
    },
  });

  visitas.reverse();

  // A marca de 2ª visita é calculada na leitura, com as visitas que estão agendadas agora:
  // o número gravado no aviso é o do momento do agendamento e envelhece quando uma é cancelada.
  const agendadasPorHorario = new Map<string, number>();
  const chave = (v: { produtoId: string; dataHora: Date }) => `${v.produtoId}|${v.dataHora.getTime()}`;
  for (const v of visitas) {
    if (v.status === 'agendada') agendadasPorHorario.set(chave(v), (agendadasPorHorario.get(chave(v)) ?? 0) + 1);
  }

  const qualificacao = (v: (typeof visitas)[number]) => v.lead.qualificacoes.find((q) => q.produtoId === v.produtoId);
  const lista = visitas.map((v) => ({
    id: v.id,
    conversaId: v.conversaId,
    lead: leadNaLista(v.lead),
    produto: v.produto.nome,
    fusoHorario: v.produto.fusoHorario,
    dataHora: v.dataHora,
    status: v.status,
    nova: v.notificacoes.length > 0,
    outrasNoMesmoHorario: v.status === 'agendada' ? (agendadasPorHorario.get(chave(v)) ?? 1) - 1 : 0,
    agendadaEm: v.createdAt,
    confirmacao: estadoDaConfirmacao(v),
    resumo: qualificacao(v)?.resumo ?? null,
    pontosVerificar: qualificacao(v)?.pontosVerificar ?? [],
  }));
  // A ordenação é estável: dentro de cada grupo fica a ordem por data que veio do banco.
  return lista.sort((a, b) => Number(b.nova) - Number(a.nova));
}

export type LeadQualificado = {
  /** Id da qualificação: o mesmo lead pode estar qualificado em mais de um produto. */
  id: string;
  lead: LeadNaLista;
  conversaId: string | null;
  produto: string;
  fusoHorario: string;
  persona: string | null;
  nivelIntencao: NivelIntencao | null;
  resumo: string | null;
  /** Visita agendada do lead neste produto, se houver. */
  visitaEm: Date | null;
  qualificadoEm: Date;
};

/** Leads qualificados, do mais recente ao mais antigo. */
export async function listarLeadsQualificados(db: Db, ctx: CtxUsuario): Promise<LeadQualificado[]> {
  const cliente = db.cliente(ctx);
  const qualificacoes = await cliente.qualificacoes.findMany({
    where: { status: 'qualificado', ...(await filtroDeProduto(db, ctx)) },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: LIMITE_LISTA_PAINEL,
    select: {
      id: true,
      leadId: true,
      produtoId: true,
      nivelIntencao: true,
      resumo: true,
      updatedAt: true,
      produto: { select: { nome: true, fusoHorario: true } },
      perfilComprador: { select: { nome: true } },
      lead: {
        select: {
          ...LEAD.select,
          conversas: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
          visitas: { where: { status: 'agendada' }, select: { produtoId: true, dataHora: true } },
        },
      },
    },
  });
  return qualificacoes.map((q) => ({
    id: q.id,
    lead: leadNaLista(q.lead),
    conversaId: q.lead.conversas[0]?.id ?? null,
    produto: q.produto.nome,
    fusoHorario: q.produto.fusoHorario,
    persona: q.perfilComprador?.nome ?? null,
    nivelIntencao: q.nivelIntencao,
    resumo: q.resumo,
    visitaEm: q.lead.visitas.find((v) => v.produtoId === q.produtoId)?.dataHora ?? null,
    qualificadoEm: q.updatedAt,
  }));
}

export type IndicacaoPendente = {
  /** Id do aviso: o mesmo lead pode ser marcado por mais de um motivo. */
  id: string;
  conversaId: string;
  lead: LeadNaLista;
  /** Produto do anúncio pelo qual o lead chegou; sem ele, o lead chegou sem origem. */
  produtoOrigem: string | null;
  motivo: MotivoIndicacao;
  /** Ninguém da equipe abriu a conversa depois da marcação. */
  nova: boolean;
  marcadoEm: Date;
};

/**
 * Leads sem produto a indicar, que a equipe decide para onde levar (A37). O aviso é do tenant que
 * o recebe. As marcações que ninguém viu vêm primeiro; em cada grupo, da mais recente à mais antiga.
 */
export async function listarIndicacoesPendentes(db: Db, ctx: CtxUsuario): Promise<IndicacaoPendente[]> {
  exigirPermissao(ctx, 'alertas.ver');
  const cliente = db.cliente(ctx);
  const avisos = await cliente.notificacoes.findMany({
    where: { tenantId: ctx.tenantId, tipo: 'indicacao_pendente' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: LIMITE_LISTA_PAINEL,
    select: {
      id: true,
      conversaId: true,
      payload: true,
      vistaEm: true,
      createdAt: true,
      conversa: { select: { lead: LEAD } },
    },
  });
  const payloadDe = (a: (typeof avisos)[number]) => (a.payload ?? {}) as { motivo?: string; produtoOrigemId?: string };
  const idsOrigem = [...new Set(avisos.flatMap((a) => payloadDe(a).produtoOrigemId ?? []))];
  const produtos = idsOrigem.length
    ? await cliente.produtos.findMany({ where: { id: { in: idsOrigem } }, select: { id: true, nome: true } })
    : [];
  const nomeDe = new Map(produtos.map((p) => [p.id, p.nome]));
  const lista = avisos.map((a): IndicacaoPendente => {
    const { motivo, produtoOrigemId } = payloadDe(a);
    return {
      id: a.id,
      conversaId: a.conversaId,
      lead: leadNaLista(a.conversa.lead),
      produtoOrigem: (produtoOrigemId && nomeDe.get(produtoOrigemId)) || null,
      motivo: MOTIVOS_INDICACAO.find((m) => m === motivo) ?? 'sem_produto',
      nova: a.vistaEm === null,
      marcadoEm: a.createdAt,
    };
  });
  return lista.sort((a, b) => Number(b.nova) - Number(a.nova));
}
