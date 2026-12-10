// Efeitos gravados na transação de quem recebe, qualifica, agenda ou transfere: evento da Meta,
// acesso do tenant ao lead e aviso à equipe. Nada aqui envia: o envio à Meta é um job (envio.ts),
// e o aviso fica no painel (B5).
import type { Relogio, Transacao } from '../base/index.ts';
import { enfileirar, PRIORIDADE } from '../fila/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { MotivoAcesso, TipoNotificacao } from '../generated/prisma/enums.ts';

/**
 * O funil que vai à Meta (A43), por momento da conversa. Quem grava o evento diz o momento, e o
 * nome sai daqui. Os de mensagens são os que a Conversions API aceita com a origem
 * business_messaging, que tem uma lista fechada: ela recusa Lead e Schedule, e não tem nome de
 * agendamento, por isso a visita sai como InitiateCheckout. Os três foram aceitos no teste com um
 * clique real. Visita não é compra: não há Purchase.
 */
export const MOMENTOS_META = Object.freeze({
  primeira_mensagem: 'LeadSubmitted',
  qualificacao: 'QualifiedLead',
  visita_agendada: 'InitiateCheckout',
} as const);
export type MomentoMeta = keyof typeof MOMENTOS_META;

/**
 * Grava o evento da atribuição ativa da conversa, no máximo um por atribuição e momento (eventId
 * único), e enfileira o envio. Sem atribuição, não há evento; sem ctwa_clid, ele fica
 * nao_enviavel. Devolve se gravou.
 */
export async function registrarEventoMeta(
  tx: Transacao,
  conversaId: string,
  momento: MomentoMeta,
  relogio: Relogio,
): Promise<boolean> {
  const agora = relogio.agora();
  const conversa = await tx.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    select: { atribuicaoAtiva: { select: { id: true, ctwaClid: true } } },
  });
  const atribuicao = conversa.atribuicaoAtiva;
  if (!atribuicao) return false;
  const eventName = MOMENTOS_META[momento];
  const eventId = `${atribuicao.id}:${eventName}`;
  const enviavel = Boolean(atribuicao.ctwaClid);
  const r = await tx.eventosMeta.createMany({
    data: {
      conversaId,
      atribuicaoId: atribuicao.id,
      eventName,
      eventId,
      eventTime: agora,
      status: enviavel ? 'pendente' : 'nao_enviavel',
      createdAt: agora,
      updatedAt: agora,
    },
    skipDuplicates: true,
  });
  if (r.count !== 1) return false;
  if (enviavel) {
    const { id } = await tx.eventosMeta.findUniqueOrThrow({ where: { eventId }, select: { id: true } });
    await enfileirar(
      tx,
      'enviarEventoMeta',
      { eventoId: id },
      { prioridade: PRIORIDADE.segundoPlano, maxAttempts: TENTATIVAS_ENVIO_EVENTO },
    );
  }
  return true;
}

/** Tentativas do job de envio. A fila espera cada vez mais entre uma e outra: cerca de 5 horas ao todo. */
export const TENTATIVAS_ENVIO_EVENTO = 10;

/** O tenant do produto passa a ver o lead. O acesso é permanente (spec, "Acesso e permissões"). */
export async function concederAcesso(
  tx: Transacao,
  p: { leadId: string; produtoId: string; motivo: MotivoAcesso },
  relogio: Relogio,
): Promise<void> {
  const agora = relogio.agora();
  const { tenantId } = await tx.produtos.findUniqueOrThrow({ where: { id: p.produtoId }, select: { tenantId: true } });
  const existe = await tx.acessosLead.findFirst({
    where: { leadId: p.leadId, tenantId, produtoId: p.produtoId, motivo: p.motivo },
    select: { id: true },
  });
  if (existe) return;
  await tx.acessosLead.create({
    data: { leadId: p.leadId, tenantId, produtoId: p.produtoId, motivo: p.motivo, createdAt: agora, updatedAt: agora },
  });
}

/** Tenant da Thrust (plataforma), que recebe os avisos. Criado na primeira vez que é preciso. */
async function tenantPlataforma(tx: Transacao, agora: Date): Promise<string> {
  const t =
    (await tx.tenants.findFirst({
      where: { tipo: 'plataforma' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    })) ??
    (await tx.tenants.create({
      data: { nome: 'Thrust', tipo: 'plataforma', createdAt: agora, updatedAt: agora },
      select: { id: true },
    }));
  return t.id;
}

/** Aviso à equipe Thrust no painel: handoff ou visita nova. */
export async function notificarEquipe(
  tx: Transacao,
  p: { conversaId: string; tipo: TipoNotificacao; visitaId?: string; payload?: Prisma.InputJsonValue },
  relogio: Relogio,
): Promise<void> {
  const agora = relogio.agora();
  await tx.notificacoes.create({
    data: {
      tenantId: await tenantPlataforma(tx, agora),
      conversaId: p.conversaId,
      visitaId: p.visitaId ?? null,
      tipo: p.tipo,
      ...(p.payload === undefined ? {} : { payload: p.payload }),
      createdAt: agora,
      updatedAt: agora,
    },
  });
}
