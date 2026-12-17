// A aba Leads: uma linha por lead da aba Conversas, e os da Triagem que o agente marcou para
// indicação (A37), com a etapa em que cada um está. A etapa é calculada na leitura, com as visitas, as qualificações e os avisos dele.
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import type { NivelIntencao, StatusVisita } from '../generated/prisma/enums.ts';
import type { MotivoIndicacao } from '../indicacao/index.ts';
import { lerConversas, NA_ABA, type ConversaNaLista } from './chat.ts';
import { filtroDeConversa, filtroDeProduto } from './escopo.ts';
import { LIMITE_LISTA_PAINEL, listarIndicacoesPendentes, precisaDeResultado, type LeadNaLista } from './listas.ts';

export const ETAPAS_DO_LEAD = [
  'em_conversa',
  'para_indicar',
  'sem_visita',
  'com_visita',
  'visitou',
  'desqualificado',
] as const;
export type EtapaDoLead = (typeof ETAPAS_DO_LEAD)[number];

export type LeadEmAberto = {
  lead: LeadNaLista;
  /** A conversa mais recente do lead. */
  conversaId: string;
  produto: string | null;
  etapa: EtapaDoLead;
  nivelIntencao: NivelIntencao | null;
  resumo: string | null;
  /** A visita que define a etapa. */
  visita: { dataHora: Date; fusoHorario: string; status: StatusVisita; precisaDeResultado: boolean } | null;
  /** Por que o agente ficou sem produto a indicar (A37). Só na etapa para_indicar. */
  motivoIndicacao: MotivoIndicacao | null;
} & Pick<ConversaNaLista, 'status' | 'aguardandoResposta' | 'avisosNaoVistos' | 'ultimaAtividade'>;

/** Do contato mais recente para o mais antigo. */
export async function listarLeads(db: Db, ctx: CtxUsuario, relogio: Relogio): Promise<LeadEmAberto[]> {
  const agora = relogio.agora();
  const veAvisos = ctx.permissoes.includes('alertas.ver');
  // A conversa que a equipe mandou para a Triagem (A49) fica só lá, mesmo com a marcação.
  const marcada = {
    dataEnvioTriagem: null,
    notificacoes: { some: { tenantId: ctx.tenantId, tipo: 'indicacao_pendente' as const } },
  };
  const where = {
    AND: [await filtroDeConversa(db, ctx), { OR: [NA_ABA.conversas, ...(veAvisos ? [marcada] : [])] }],
  };
  const porLead = new Map<string, ConversaNaLista>();
  for (const c of await lerConversas(db, ctx, relogio, { where, take: LIMITE_LISTA_PAINEL })) {
    const outra = porLead.get(c.lead.id);
    if (!outra || c.ultimaAtividade > outra.ultimaAtividade) porLead.set(c.lead.id, c);
  }
  const leadId = { in: [...porLead.keys()] };
  const doProduto = await filtroDeProduto(db, ctx);
  const cliente = db.cliente(ctx);
  const [visitas, qualificacoes, indicacoes] = await Promise.all([
    cliente.visitas.findMany({
      where: { leadId, status: { not: 'cancelada' }, ...doProduto },
      orderBy: [{ dataHora: 'desc' }, { id: 'desc' }],
      select: {
        leadId: true,
        dataHora: true,
        status: true,
        produto: { select: { nome: true, fusoHorario: true } },
      },
    }),
    cliente.qualificacoes.findMany({
      where: { leadId, ...doProduto },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { leadId: true, status: true, nivelIntencao: true, resumo: true, produto: { select: { nome: true } } },
    }),
    veAvisos ? listarIndicacoesPendentes(db, ctx) : [],
  ]);

  return [...porLead.values()]
    .map((c): LeadEmAberto => {
      const doLead = visitas.filter((v) => v.leadId === c.lead.id);
      const aberta =
        doLead.findLast((v) => v.status === 'agendada' && v.dataHora > agora) ??
        doLead.find((v) => precisaDeResultado(v, agora));
      const realizada = doLead.find((v) => v.status === 'realizada');
      const quals = qualificacoes.filter((q) => q.leadId === c.lead.id);
      const qualificado = quals.find((q) => q.status === 'qualificado');
      const q = qualificado ?? quals[0];
      const indicacao = indicacoes
        .filter((i) => i.lead.id === c.lead.id)
        .sort((a, b) => b.marcadoEm.getTime() - a.marcadoEm.getTime())[0];
      const etapa: EtapaDoLead = aberta
        ? 'com_visita'
        : realizada
          ? 'visitou'
          : qualificado
            ? 'sem_visita'
            : indicacao
              ? 'para_indicar'
              : quals.length > 0 && quals.every((x) => x.status === 'desqualificado')
                ? 'desqualificado'
                : 'em_conversa';
      const visita = aberta ?? (etapa === 'visitou' ? realizada : undefined);
      return {
        lead: c.lead,
        conversaId: c.id,
        produto: visita?.produto.nome ?? q?.produto.nome ?? c.produto,
        etapa,
        nivelIntencao: q?.nivelIntencao ?? null,
        resumo: q?.resumo ?? null,
        visita: visita
          ? {
              dataHora: visita.dataHora,
              fusoHorario: visita.produto.fusoHorario,
              status: visita.status,
              precisaDeResultado: precisaDeResultado(visita, agora),
            }
          : null,
        motivoIndicacao: etapa === 'para_indicar' ? (indicacao?.motivo ?? null) : null,
        status: c.status,
        aguardandoResposta: c.aguardandoResposta,
        avisosNaoVistos: c.avisosNaoVistos,
        ultimaAtividade: c.ultimaAtividade,
      };
    })
    .sort((a, b) => b.ultimaAtividade.getTime() - a.ultimaAtividade.getTime());
}
