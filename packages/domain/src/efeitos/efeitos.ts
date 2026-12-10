// Efeitos gravados na transação de quem recebe, qualifica, agenda ou transfere: evento da Meta,
// acesso do tenant ao lead e aviso à equipe. Nada aqui envia: o envio à Meta é um job, e o aviso
// fica no painel (B5).
import type { Relogio, Transacao } from '../base/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { MotivoAcesso, TipoNotificacao } from '../generated/prisma/enums.ts';

/**
 * O funil que vai à Meta (A43): LeadSubmitted na primeira mensagem de uma atribuição, QualifiedLead
 * na primeira qualificação e InitiateCheckout na visita agendada. Visita não é compra: não há
 * Purchase. Os nomes são os que a Conversions API aceita em evento de mensagens, que tem uma lista
 * fechada e recusa Lead e Schedule. Nenhum nome da lista fala de agendamento: o InitiateCheckout
 * foi o escolhido para a visita, e os três foram aceitos no teste com um clique real.
 */
export type EventoMeta = 'LeadSubmitted' | 'QualifiedLead' | 'InitiateCheckout';

/**
 * Grava o evento da atribuição ativa da conversa, no máximo um por atribuição e tipo (eventId
 * único). Sem atribuição, não há evento; sem ctwa_clid, ele fica nao_enviavel. Devolve se gravou.
 */
export async function registrarEventoMeta(
  tx: Transacao,
  conversaId: string,
  eventName: EventoMeta,
  relogio: Relogio,
): Promise<boolean> {
  const agora = relogio.agora();
  const conversa = await tx.conversas.findUniqueOrThrow({
    where: { id: conversaId },
    select: { atribuicaoAtiva: { select: { id: true, ctwaClid: true } } },
  });
  const atribuicao = conversa.atribuicaoAtiva;
  if (!atribuicao) return false;
  const r = await tx.eventosMeta.createMany({
    data: {
      conversaId,
      atribuicaoId: atribuicao.id,
      eventName,
      eventId: `${atribuicao.id}:${eventName}`,
      eventTime: agora,
      status: atribuicao.ctwaClid ? 'pendente' : 'nao_enviavel',
      createdAt: agora,
      updatedAt: agora,
    },
    skipDuplicates: true,
  });
  return r.count === 1;
}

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
