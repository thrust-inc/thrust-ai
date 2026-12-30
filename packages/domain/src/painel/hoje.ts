// A fila da aba Hoje: o que espera alguém da equipe, do mais urgente para o menos. Nada aqui é
// gravado: cada item sai do estado das conversas, das visitas e dos avisos, e some quando é resolvido.
import type { ModelosDeAtendimento } from '../atendimento/index.ts';
import type { CtxUsuario, Db, Relogio } from '../base/index.ts';
import type { MotivoIndicacao } from '../indicacao/index.ts';
import { JANELA_MS } from '../saida/index.ts';
import { NA_ABA } from './chat.ts';
import { filtroDeConversa, filtroDeProduto } from './escopo.ts';
import {
  LEAD,
  LIMITE_LISTA_PAINEL,
  listarIndicacoesPendentes,
  listarVisitas,
  nomeDe,
  precisaDeResultado,
  type LeadNaLista,
} from './listas.ts';
import { passagensDasConversas, tenantDoFiltro, type PassagemNoPainel } from './passagem.ts';
import { listarEsperandoHorario } from './visita.ts';

/** Com quanta antecedência a janela de 24 h que vai fechar entra na fila. */
export const AVISO_JANELA_MS = 3 * 3600_000;

type Base = {
  conversaId: string;
  lead: LeadNaLista;
  /** Desde quando espera, quando a janela fecha ou a hora da visita, conforme o tipo. */
  quando: Date;
};
export type Pendencia = Base &
  (
    | {
        tipo: 'responder';
        /** Por que a conversa foi para o especialista. Nulo na que a equipe assumiu. */
        passagem: PassagemNoPainel | null;
        mensagem: string | null;
      }
    /** O lead aceitou a visita e espera o especialista confirmar o horário. Fica até a visita ser marcada. */
    | { tipo: 'marcar'; produto: string; preferencia: string[]; mensagem: string | null }
    /** A última mensagem é nossa, e a janela fecha logo ou já fechou. */
    | { tipo: 'janela' | 'parada' }
    | { tipo: 'confirmar' | 'resultado'; visitaId: string; produto: string; fusoHorario: string }
    | { tipo: 'indicar'; motivo: MotivoIndicacao }
  );

const ORDEM: Pendencia['tipo'][] = ['responder', 'marcar', 'janela', 'confirmar', 'resultado', 'parada', 'indicar'];
/** Nestes, o mais antigo, ou o que vence antes, vem primeiro. Nos outros, o mais recente. */
const MAIS_CEDO_PRIMEIRO = new Set<Pendencia['tipo']>(['responder', 'marcar', 'janela', 'confirmar']);

export async function listarPendencias(
  db: Db,
  ctx: CtxUsuario,
  relogio: Relogio,
  modelos: ModelosDeAtendimento,
): Promise<Pendencia[]> {
  const agora = relogio.agora();
  const [daEquipe, visitas, indicacoes, esperando] = await Promise.all([
    conversasDaEquipe(db, ctx, agora, modelos),
    listarVisitas(db, ctx),
    ctx.permissoes.includes('alertas.ver') ? listarIndicacoesPendentes(db, ctx) : [],
    ctx.permissoes.includes('conversas.responder') ? listarEsperandoHorario(db, ctx, modelos) : [],
  ]);
  // Quem espera o horário tem uma linha só, a de marcar a visita, com o que o lead escreveu por último.
  const marcar = new Map(esperando.map((e) => [e.conversaId, e]));
  const conversas = daEquipe.filter((p) => !marcar.has(p.conversaId));
  const deMarcar = esperando.map((e): Pendencia => {
    const outra = daEquipe.find((p) => p.conversaId === e.conversaId);
    return {
      tipo: 'marcar',
      conversaId: e.conversaId,
      lead: e.lead,
      quando: e.passadaEm,
      produto: e.produto,
      preferencia: e.preferencia,
      mensagem: outra?.tipo === 'responder' ? outra.mensagem : null,
    };
  });
  const daVisita = visitas.flatMap((v): Pendencia[] => {
    const tipo = precisaDeResultado(v, agora)
      ? 'resultado'
      : v.status === 'agendada' && v.dataHora > agora && v.confirmacao === 'sem_resposta'
        ? 'confirmar'
        : null;
    if (!tipo) return [];
    const { conversaId, lead, produto, fusoHorario } = v;
    return [{ tipo, conversaId, lead, quando: v.dataHora, visitaId: v.id, produto, fusoHorario }];
  });
  // Só a que ninguém abriu: a marcação ainda não tem como ser resolvida no painel.
  const deIndicacao = indicacoes
    .filter((i) => i.nova)
    .map((i): Pendencia => ({
      tipo: 'indicar',
      conversaId: i.conversaId,
      lead: i.lead,
      quando: i.marcadoEm,
      motivo: i.motivo,
    }));
  return [...conversas, ...deMarcar, ...daVisita, ...deIndicacao].sort(
    (a, b) =>
      ORDEM.indexOf(a.tipo) - ORDEM.indexOf(b.tipo) ||
      (a.quando.getTime() - b.quando.getTime()) * (MAIS_CEDO_PRIMEIRO.has(a.tipo) ? 1 : -1),
  );
}

async function conversasDaEquipe(
  db: Db,
  ctx: CtxUsuario,
  agora: Date,
  modelos: ModelosDeAtendimento,
): Promise<Pendencia[]> {
  const cliente = db.cliente(ctx);
  const conversas = await cliente.conversas.findMany({
    where: { ...(await filtroDeConversa(db, ctx)), status: 'com_humano', dataOptOut: null },
    orderBy: [{ dataUltimaEntrada: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    take: LIMITE_LISTA_PAINEL,
    select: {
      id: true,
      dataUltimaEntrada: true,
      updatedAt: true,
      lead: LEAD,
      mensagens: {
        where: { interna: false },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { direcao: true, texto: true, createdAt: true, dataWhatsapp: true },
      },
      notificacoes: {
        where: { tenantId: ctx.tenantId, tipo: 'handoff' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { vistaEm: true },
      },
    },
  });
  const passagens = await passagensDasConversas(
    cliente,
    conversas.map((c) => c.id),
    modelos,
    tenantDoFiltro(await filtroDeProduto(db, ctx)),
  );
  return conversas.flatMap((c): Pendencia[] => {
    const ultima = c.mensagens[0];
    const aviso = c.notificacoes[0];
    const lead = { id: c.lead.id, nome: nomeDe(c.lead), telefone: c.lead.telefone };
    const item = { conversaId: c.id, lead };
    const desde = ultima?.dataWhatsapp ?? ultima?.createdAt ?? c.dataUltimaEntrada ?? c.updatedAt;
    if (ultima?.direcao === 'entrada' || (aviso && !aviso.vistaEm)) {
      return [
        {
          ...item,
          tipo: 'responder',
          quando: desde,
          passagem: passagens.get(c.id) ?? null,
          mensagem: ultima?.direcao === 'entrada' ? ultima.texto : null,
        },
      ];
    }
    const fechaEm = c.dataUltimaEntrada && new Date(c.dataUltimaEntrada.getTime() + JANELA_MS);
    if (!fechaEm || fechaEm <= agora) return [{ ...item, tipo: 'parada', quando: desde }];
    if (fechaEm.getTime() - agora.getTime() > AVISO_JANELA_MS) return [];
    return [{ ...item, tipo: 'janela', quando: fechaEm }];
  });
}

/** Conversas que o agente tocou sozinho: o lead escreveu nas últimas 24 h. */
export type ComAgente = { conversas: number; triagem: number };

export async function contarComAgente(db: Db, ctx: CtxUsuario, relogio: Relogio): Promise<ComAgente> {
  const desde = new Date(relogio.agora().getTime() - JANELA_MS);
  const daConversa = await filtroDeConversa(db, ctx);
  const contar = (aba: keyof typeof NA_ABA) =>
    db.cliente(ctx).conversas.count({
      where: { AND: [daConversa, NA_ABA[aba], { status: 'ativa', dataUltimaEntrada: { gt: desde } }] },
    });
  const [conversas, triagem] = await Promise.all([contar('conversas'), contar('triagem')]);
  return { conversas, triagem };
}
