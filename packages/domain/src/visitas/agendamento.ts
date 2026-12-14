// SERVIÇO DE VISITAS: agendar, remarcar e cancelar, pelas tools e pelo CHAT, com as mesmas regras.
// Lead qualificado no produto, horário livre dentro da janela, uma visita ativa por lead e produto.
// Os envios cujo horário já passou nascem marcados como feitos, sem envio (24 h e 2 h antes).
import type { Relogio, Transacao } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import type { ErroTool } from '../conversas/index.ts';
import { concederAcesso, marcarConversaReal, notificarEquipe, registrarEventoMeta } from '../efeitos/index.ts';
import { formatarNoFuso } from './horarios.ts';
import { horariosLivres } from './janela.ts';

const HORA = 3600_000;

/** Marcas dos envios que, pelo horário da visita, já passaram. */
function marcasDeEnvio(dataHora: Date, agora: Date) {
  const falta = dataHora.getTime() - agora.getTime();
  return {
    dataEnvioConfirmacao: falta < 24 * HORA ? agora : null,
    dataEnvioLembrete: falta < 2 * HORA ? agora : null,
    dataEnvioVerificacao1: null,
    dataEnvioVerificacao2: null,
  };
}

const erro = (codigo: ErroTool['codigo'], orientacao: string): ErroTool => ({ ok: false, codigo, orientacao });
const HORARIO_INDISPONIVEL = erro(
  'horario_indisponivel',
  'Esse horário não está livre. Consulte obterJanelaVisitas e ofereça um dos horários devolvidos.',
);

async function horarioLivre(tx: Transacao, produtoId: string, horario: Date, agora: Date) {
  const livres = await horariosLivres(tx, produtoId, agora);
  return livres?.horarios.some((h) => h.getTime() === horario.getTime()) ?? false;
}

export type VisitaAgendada = {
  ok: true;
  visitaId: string;
  dataHora: string;
  diaSemana: string;
  endereco: string | null;
};

export async function agendarVisita(
  tx: Transacao,
  p: {
    leadId: string;
    conversaId: string;
    produtoId: string;
    horario: Date;
    nomeCompleto?: string;
    agendadaPor?: string;
  },
  relogio: Relogio,
): Promise<VisitaAgendada | ErroTool> {
  const agora = relogio.agora();
  if (Number.isNaN(p.horario.getTime())) return erro('parametro_invalido', 'O horário precisa estar em ISO 8601.');
  const qualificacao = await tx.qualificacoes.findUnique({
    where: { leadId_produtoId: { leadId: p.leadId, produtoId: p.produtoId } },
    select: { status: true },
  });
  if (qualificacao?.status !== 'qualificado') {
    return erro(
      'nao_qualificado',
      'O lead ainda não está qualificado neste produto: siga com as perguntas que faltam.',
    );
  }
  const ativa = await tx.visitas.findFirst({
    where: { leadId: p.leadId, produtoId: p.produtoId, status: 'agendada' },
    select: { id: true },
  });
  if (ativa) {
    return erro('parametro_invalido', 'O lead já tem visita marcada neste produto: use alterarVisita para remarcar.');
  }
  if (!(await horarioLivre(tx, p.produtoId, p.horario, agora))) return HORARIO_INDISPONIVEL;

  const produto = await tx.produtos.findUniqueOrThrow({ where: { id: p.produtoId } });
  const visita = await tx.visitas.create({
    data: {
      leadId: p.leadId,
      produtoId: p.produtoId,
      conversaId: p.conversaId,
      dataHora: p.horario,
      agendadaPor: p.agendadaPor ?? null,
      ...marcasDeEnvio(p.horario, agora),
      createdAt: agora,
      updatedAt: agora,
    },
  });
  if (p.nomeCompleto?.trim()) {
    await tx.leads.update({ where: { id: p.leadId }, data: { nomeCompleto: p.nomeCompleto.trim(), updatedAt: agora } });
  }
  const conversa = await tx.conversas.findUniqueOrThrow({ where: { id: p.conversaId }, select: { dataOptOut: true } });
  if (conversa.dataOptOut) {
    await tx.conversas.update({ where: { id: p.conversaId }, data: { dataOptOut: null, updatedAt: agora } });
    await registrarEvento(
      tx,
      {
        tipo: 'opt_out_desfeito',
        entidade: 'Conversas',
        entidadeId: p.conversaId,
        ator: ator(p),
        dados: { visitaId: visita.id },
      },
      relogio,
    );
  }
  const noMesmoHorario = await tx.visitas.count({
    where: { produtoId: p.produtoId, dataHora: p.horario, status: 'agendada' },
  });
  const f = formatarNoFuso(p.horario, produto.fusoHorario);
  await notificarEquipe(
    tx,
    {
      conversaId: p.conversaId,
      visitaId: visita.id,
      tipo: 'visita_nova',
      payload: { produto: produto.nome, dataHora: f.iso, visitasNoMesmoHorario: noMesmoHorario },
    },
    relogio,
  );
  await marcarConversaReal(tx, p.conversaId, relogio); // quem agendou conversou de fato (A47)
  await registrarEventoMeta(tx, p.conversaId, 'visita_agendada', relogio);
  await concederAcesso(tx, { leadId: p.leadId, produtoId: p.produtoId, motivo: 'agendou' }, relogio);
  await registrarEvento(
    tx,
    { tipo: 'visita_agendada', entidade: 'Visitas', entidadeId: visita.id, ator: ator(p), dados: { dataHora: f.iso } },
    relogio,
  );
  return {
    ok: true,
    visitaId: visita.id,
    dataHora: f.iso,
    diaSemana: f.diaSemana,
    endereco:
      produto.enderecoVisita ?? ([produto.endereco, produto.bairro, produto.cidade].filter(Boolean).join(', ') || null),
  };
}

const ator = (p: { agendadaPor?: string }) => (p.agendadaPor ? ('usuario' as const) : ('agente' as const));

export type AcaoVisita =
  | { leadId: string; visitaId: string; acao: 'remarcar'; novoHorario: Date; userId?: string }
  | { leadId: string; visitaId: string; acao: 'cancelar'; userId?: string };

export async function alterarVisita(
  tx: Transacao,
  p: AcaoVisita,
  relogio: Relogio,
): Promise<{ ok: true; visitaId: string; status: string; dataHora: string } | ErroTool> {
  const agora = relogio.agora();
  const visita = await tx.visitas.findFirst({
    where: { id: p.visitaId, leadId: p.leadId, status: 'agendada' },
    include: { produto: { select: { fusoHorario: true } } },
  });
  if (!visita) return erro('visita_nao_encontrada', 'Não há visita marcada com esse id para este lead.');
  if (visita.dataHora <= agora) {
    return erro('fora_do_horario', 'O horário dessa visita já passou: pergunte ao lead como foi.');
  }
  const atorEvento = p.userId ? ('usuario' as const) : ('agente' as const);
  const fuso = visita.produto.fusoHorario;

  if (p.acao === 'cancelar') {
    await tx.visitas.update({ where: { id: visita.id }, data: { status: 'cancelada', updatedAt: agora } });
    await registrarEvento(
      tx,
      { tipo: 'visita_cancelada', entidade: 'Visitas', entidadeId: visita.id, ator: atorEvento, userId: p.userId },
      relogio,
    );
    return { ok: true, visitaId: visita.id, status: 'cancelada', dataHora: formatarNoFuso(visita.dataHora, fuso).iso };
  }

  if (Number.isNaN(p.novoHorario.getTime())) return erro('parametro_invalido', 'O horário precisa estar em ISO 8601.');
  if (!(await horarioLivre(tx, visita.produtoId, p.novoHorario, agora))) return HORARIO_INDISPONIVEL;
  // Remarcar limpa as marcas de envio e aplica a regra ao novo horário. Não gera evento da Meta.
  await tx.visitas.update({
    where: { id: visita.id },
    data: { dataHora: p.novoHorario, ...marcasDeEnvio(p.novoHorario, agora), updatedAt: agora },
  });
  const de = formatarNoFuso(visita.dataHora, fuso).iso;
  const para = formatarNoFuso(p.novoHorario, fuso).iso;
  await registrarEvento(
    tx,
    {
      tipo: 'visita_remarcada',
      entidade: 'Visitas',
      entidadeId: visita.id,
      ator: atorEvento,
      userId: p.userId,
      dados: { de, para },
    },
    relogio,
  );
  return { ok: true, visitaId: visita.id, status: 'agendada', dataHora: para };
}
