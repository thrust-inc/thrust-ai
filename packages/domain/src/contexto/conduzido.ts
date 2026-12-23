// Contexto do turno na conversa conduzida por um modelo de atendimento. Traz o que o agente precisa
// para o turno: a data, por que o turno roda, o andamento (objetivo da vez, o que já foi respondido,
// a passagem devida), o produto e as visitas. Persona, qualificação e triagem não entram: o tom e a
// ordem vêm da definição, e quem qualifica é o DOMAIN.
import {
  atendimentoParaAgente,
  calcularAndamento,
  duvidasDoProduto,
  lerSituacao,
  lerRespostas,
  type Andamento,
  type AtendimentoParaAgente,
  type Lembrete,
  type ModeloDeAtendimento,
  type MomentoDeLembrete,
} from '../atendimento/index.ts';
import { FINALIDADE, lerRetomadas } from '../agendador/index.ts';
import type { Cliente, Transacao } from '../base/index.ts';
import { consultarProduto, resolverAnuncio, type AnuncioResolvido, type ItemProduto } from '../catalogo/index.ts';
import { calcularPerfil, formatarNoFuso, type NomeTool, type PerfilDoTurno } from '../visitas/index.ts';

export type MotivoDoTurno = 'mensagem_lead' | 'nudge' | 'confirmacao' | 'lembrete' | 'verificacao';

/** O resumo do produto que vai no contexto: só o que é proativo e tem texto, mais os temas. */
async function resumo(db: Cliente | Transacao, produtoId: string) {
  const r = await consultarProduto(db, { produtoId });
  if (!r.ok || r.tipo !== 'resumo') return null;
  const comTexto = (i: ItemProduto) => i.resposta !== null || i.detalhes !== undefined;
  const itens = r.itens.filter(comTexto);
  return { ...r.produto, itens, temas: r.temas, reservado: r.reservado };
}

export interface ContextoConduzido {
  agora: { data: string; hora: string; diaSemana: string; fuso: string };
  /** Por que o turno roda. Fora de mensagem_lead, o lead não escreveu: é a Thrust que inicia. */
  /**
   * O lead chegou, neste turno, pela mensagem pronta de um formulário do produto: parte das
   * respostas já está registrada, e a definição orienta como seguir.
   */
  formulario?: { resultado: string; orientacao: string };
  /**
   * O lembrete saiu por template, com a janela de 24 h fechada, e o lead respondeu: o template não
   * traz o que a definição orienta, então a orientação vai junto para a resposta completar.
   */
  lembreteDaVisita?: { quando: MomentoDeLembrete; orientacao: string; falaExemplo?: string };
  /** Nos lembretes da visita, vai junto o que a definição orienta para aquele momento. */
  motivoDoTurno: { tipo: MotivoDoTurno; visitaId?: string; orientacao?: string; falaExemplo?: string };
  /** Categorias que a Moderation marcou nas mensagens do lead deste turno. Só vem quando há alguma. */
  moderacao?: string[];
  atendimento: AtendimentoParaAgente;
  /** Como o lead pediu para ser chamado. O nome do perfil do WhatsApp não entra. */
  lead: { nome: string | null };
  produtoAtivo: NonNullable<Awaited<ReturnType<typeof resumo>>> & { id: string };
  /** As dúvidas frequentes do produto que o agente oferece no convite. A resposta sai de consultarProduto, pelo tema. */
  duvidasFrequentes: { rotulo: string; tema: string; quandoOferecer: string | null }[];
  /** O anúncio pelo qual o lead chegou: um dado sobre a origem. */
  anuncio: AnuncioResolvido['anuncio'];
  gancho: string | null;
  visitaEmFoco: { id: string; produto: string; dataHora: string } | null;
  visitas: { id: string; produto: string; dataHora: string; status: string }[];
}

/** O envio do Agendador que corresponde a cada lembrete da definição. */
const MOMENTO_DO_LEMBRETE: Partial<Record<MotivoDoTurno, MomentoDeLembrete>> = {
  confirmacao: 'vespera',
  lembrete: 'duas_horas_antes',
};

/** A finalidade do template de cada lembrete, quando ele sai com a janela de 24 h fechada. */
const MOMENTO_DO_TEMPLATE: Record<string, MomentoDeLembrete> = {
  [FINALIDADE.confirmacao]: 'vespera',
  [FINALIDADE.lembrete]: 'duas_horas_antes',
};

/** Ferramentas de visita que só cabem quando a conversa tem a visita certa. */
const SO_COM_VISITA: readonly NomeTool[] = ['alterarVisita', 'registrarResultadoVisita'];

/**
 * As ferramentas que o motor liberou, menos as de visita que o momento da conversa não comporta. O
 * registro de resposta é do mecanismo, e não da definição: existe enquanto há objetivo a responder.
 */
export function ferramentasDoTurno(andamento: Andamento, perfil: PerfilDoTurno): NomeTool[] {
  const liberadas = andamento.ferramentas.filter((f) => !SO_COM_VISITA.includes(f) || perfil.tools.includes(f));
  const registra = !andamento.passagem && andamento.pendentes.length > 0;
  return registra ? [...liberadas, 'registrarResposta'] : liberadas;
}

/** A retomada que este turno escreve: a última que o Agendador contou na conversa. */
async function retomadaDoTurno(
  db: Cliente | Transacao,
  conversaId: string,
  modelo: string,
): Promise<{ orientacao: string; falaExemplo?: null } | undefined> {
  const { nudgesEnviados } = await db.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    select: { nudgesEnviados: true },
  });
  const retomada = (await lerRetomadas(db, modelo))[nudgesEnviados - 1];
  return retomada?.orientacao ? { orientacao: retomada.orientacao } : undefined;
}

/**
 * O lembrete da visita que saiu por template e que o agente ainda não completou: o último template
 * de lembrete desta visita, se depois dele o agente não escreveu nada.
 */
async function lembretePorResponder(
  db: Cliente | Transacao,
  conversaId: string,
  visitaId: string,
  modelo: ModeloDeAtendimento,
): Promise<Lembrete | null> {
  const visita = await db.visitas.findUnique({
    where: { id: visitaId },
    select: { dataEnvioConfirmacao: true, dataEnvioLembrete: true },
  });
  const desde = visita?.dataEnvioConfirmacao ?? visita?.dataEnvioLembrete;
  if (!desde) return null;
  const template = await db.mensagens.findFirst({
    where: {
      conversaId,
      direcao: 'saida',
      origem: 'template',
      createdAt: { gte: desde },
      template: { finalidade: { in: Object.keys(MOMENTO_DO_TEMPLATE) } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { createdAt: true, template: { select: { finalidade: true } } },
  });
  if (!template?.template) return null;
  const doAgente = await db.mensagens.count({
    where: { conversaId, direcao: 'saida', origem: 'agente', createdAt: { gt: template.createdAt } },
  });
  if (doAgente > 0) return null;
  const momento = MOMENTO_DO_TEMPLATE[template.template.finalidade];
  return modelo.definicao.lembretes.find((l) => l.quando === momento) ?? null;
}

export async function montarContextoConduzido(
  db: Cliente | Transacao,
  p: { conversaId: string; produtoId: string },
  modelo: ModeloDeAtendimento,
  agora: Date,
  turn?: { id?: string; trigger: MotivoDoTurno; visitaId: string | null },
): Promise<{
  contexto: ContextoConduzido;
  ferramentas: NomeTool[];
  perfil: PerfilDoTurno;
  leadId: string;
  produtoAtivoId: string;
}> {
  const conversa = await db.conversas.findUniqueOrThrow({
    where: { id: p.conversaId },
    select: { leadId: true, lead: { select: { nomePreferido: true } } },
  });
  const produto = await db.produtos.findUniqueOrThrow({ where: { id: p.produtoId }, select: { fusoHorario: true } });
  const resumoProduto = await resumo(db, p.produtoId);
  if (!resumoProduto) throw new Error(`produto ${p.produtoId} sem resumo: não está ativo`);
  const duvidas = await duvidasDoProduto(db, p.produtoId);
  const anuncio = await resolverAnuncio(db, p.conversaId);
  const perfil = await calcularPerfil(db, p.conversaId, agora);
  const andamento = calcularAndamento(
    modelo.definicao,
    await lerRespostas(db, p.conversaId),
    await lerSituacao(db, p.conversaId),
  );

  const visitas = await db.visitas.findMany({
    where: { conversaId: p.conversaId, status: { not: 'cancelada' } },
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
  const f = formatarNoFuso(agora, produto.fusoHorario);
  const respondeAoLead = (turn?.trigger ?? 'mensagem_lead') === 'mensagem_lead';
  const porResponder =
    respondeAoLead && perfil.perfil === 'qualificar_agendar' && perfil.visitaEmFoco
      ? await lembretePorResponder(db, p.conversaId, perfil.visitaEmFoco.id, modelo)
      : null;
  const doFormulario =
    turn?.id && modelo.definicao.formulario
      ? await db.mensagens.findFirst({
          where: { turnId: turn.id, direcao: 'entrada', formulario: { not: null } },
          select: { formulario: true },
        })
      : null;
  const momento = turn && MOMENTO_DO_LEMBRETE[turn.trigger];
  const lembrete =
    turn?.trigger === 'nudge'
      ? await retomadaDoTurno(db, p.conversaId, modelo.definicao.codigo)
      : momento
        ? modelo.definicao.lembretes.find((l) => l.quando === momento)
        : undefined;
  return {
    contexto: {
      agora: { data: f.data, hora: f.hora, diaSemana: f.diaSemana, fuso: produto.fusoHorario },
      motivoDoTurno: {
        tipo: turn?.trigger ?? 'mensagem_lead',
        ...(turn?.visitaId ? { visitaId: turn.visitaId } : {}),
        ...(lembrete ? { orientacao: lembrete.orientacao } : {}),
        ...(lembrete?.falaExemplo ? { falaExemplo: lembrete.falaExemplo } : {}),
      },
      atendimento: atendimentoParaAgente(modelo.definicao, andamento),
      lead: { nome: conversa.lead.nomePreferido },
      produtoAtivo: { id: p.produtoId, ...resumoProduto },
      duvidasFrequentes: duvidas,
      anuncio: anuncio.anuncio,
      gancho: anuncio.gancho,
      ...(doFormulario
        ? {
            formulario: {
              resultado: doFormulario.formulario!.split(':')[1] ?? '',
              orientacao: modelo.definicao.formulario!.orientacao,
            },
          }
        : {}),
      ...(porResponder
        ? {
            lembreteDaVisita: {
              quando: porResponder.quando,
              orientacao: porResponder.orientacao,
              ...(porResponder.falaExemplo ? { falaExemplo: porResponder.falaExemplo } : {}),
            },
          }
        : {}),
      visitaEmFoco: foco ? { id: foco.id, produto: foco.produto, dataHora: foco.dataHora } : null,
      visitas: visitasCtx,
    },
    ferramentas: ferramentasDoTurno(andamento, perfil),
    perfil,
    leadId: conversa.leadId,
    produtoAtivoId: p.produtoId,
  };
}
