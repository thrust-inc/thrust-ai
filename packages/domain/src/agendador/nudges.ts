// Agendador, nudges de conversa parada (spec, "Janela de 24 horas e mensagens iniciadas pela
// Thrust"): até 3 por janela, o primeiro 2 h depois da última mensagem do lead (ou da resposta da
// equipe ou da devolução ao agente que vieram depois dela, A50) e cada um 2 h depois do anterior.
// Só dentro da janela, em conversa ativa, sem opt-out, fora do silêncio das 22h às 8h, e sem visita
// agendada no produto ativo da conversa (A38). Só recebe nudge a conversa em que o lead conversou de
// fato, no julgamento do agente (A45), ou em que qualificou ou agendou (A47).
// O nudge vira um Turn, e o agente escreve a mensagem a partir do histórico.
import { CTX_SISTEMA, type Db, type Relogio, type Transacao } from '../base/index.ts';
import { enfileirarTurno } from '../entrada/index.ts';
import { travarConversa } from '../fila/index.ts';
import { JANELA_MS, validarEnvio } from '../saida/index.ts';
import { formatarNoFuso } from '../visitas/index.ts';

export const NUDGES_POR_JANELA = 3;
export const INTERVALO_NUDGE_MS = 2 * 3600_000;
/** Silêncio dos nudges, em hora local do produto ativo: das 22h às 8h. */
export const SILENCIO = { inicio: 22, fim: 8 } as const;
const FUSO_PADRAO = 'America/Sao_Paulo';

export function emSilencio(agora: Date, fuso: string): boolean {
  const hora = Number(formatarNoFuso(agora, fuso).hora.slice(0, 2));
  return hora >= SILENCIO.inicio || hora < SILENCIO.fim;
}

/**
 * Desde quando a conversa está parada, para o primeiro nudge: o mais recente entre a última mensagem
 * do lead, a última resposta da equipe depois dela e a última devolução ao agente depois dela (A50).
 * Quem acabou de ser atendido pela equipe não recebe nudge minutos depois de a conversa voltar ao
 * agente, com ou sem resposta da equipe.
 */
async function inicioDoSilencio(tx: Transacao, conversaId: string, ultimaEntrada: Date): Promise<Date> {
  const [resposta, devolucao] = await Promise.all([
    tx.mensagens.findFirst({
      where: { conversaId, direcao: 'saida', origem: 'humano', interna: false, createdAt: { gt: ultimaEntrada } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
    tx.eventos.findFirst({
      where: {
        entidade: 'Conversas',
        entidadeId: conversaId,
        tipo: 'conversa_devolvida',
        createdAt: { gt: ultimaEntrada },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
  ]);
  return new Date(
    Math.max(ultimaEntrada.getTime(), resposta?.createdAt.getTime() ?? 0, devolucao?.createdAt.getTime() ?? 0),
  );
}

export async function agendarNudges(db: Db, relogio: Relogio): Promise<void> {
  const agora = relogio.agora();
  const cliente = db.cliente(CTX_SISTEMA);
  const candidatas = await cliente.conversas.findMany({
    where: {
      status: 'ativa',
      dataOptOut: null,
      dataPedidoOptOut: null,
      conversaReal: true,
      nudgesEnviados: { lt: NUDGES_POR_JANELA },
      dataUltimaEntrada: {
        gt: new Date(agora.getTime() - JANELA_MS),
        lte: new Date(agora.getTime() - INTERVALO_NUDGE_MS),
      },
    },
    select: { id: true },
  });
  for (const c of candidatas) {
    await cliente.$transaction(async (tx) => {
      await travarConversa(tx, c.id);
      const conversa = await tx.conversas.findUniqueOrThrow({
        where: { id: c.id },
        include: { produtoAtivo: { select: { fusoHorario: true } } },
      });
      if (conversa.status !== 'ativa' || conversa.nudgesEnviados >= NUDGES_POR_JANELA) return;
      if (!conversa.conversaReal) return; // o lead não chegou a conversar (A45)
      if (!validarEnvio(conversa, 'thrust', agora).ok) return; // janela fechada ou opt-out
      // O primeiro conta da última mensagem do lead, ou da resposta da equipe ou da devolução ao
      // agente que vieram depois dela; os seguintes, do nudge anterior.
      const base =
        conversa.nudgesEnviados > 0 && conversa.dataUltimoNudge
          ? conversa.dataUltimoNudge
          : await inicioDoSilencio(tx, conversa.id, conversa.dataUltimaEntrada!);
      if (agora.getTime() - base.getTime() < INTERVALO_NUDGE_MS) return;
      // O nudge que cai no silêncio espera: sai às 8h, se a janela ainda estiver aberta.
      if (emSilencio(agora, conversa.produtoAtivo?.fusoHorario ?? FUSO_PADRAO)) return;

      // Lead desqualificado em tudo o que foi avaliado não recebe nudge (A12).
      const qualificacoes = await tx.qualificacoes.findMany({
        where: { leadId: conversa.leadId },
        select: { status: true },
      });
      if (qualificacoes.length > 0 && qualificacoes.every((q) => q.status === 'desqualificado')) return;

      // Com visita agendada no produto ativo da conversa, quem fala com o lead são os envios da
      // visita (A38). A visita em outro produto não bloqueia.
      if (conversa.produtoAtivoId) {
        const visita = await tx.visitas.findFirst({
          where: { leadId: conversa.leadId, produtoId: conversa.produtoAtivoId, status: 'agendada' },
          select: { id: true },
        });
        if (visita) return;
      }

      // Com outro Turn pendente ou rodando, o nudge espera e não conta (A2).
      const emCurso = await tx.turns.findFirst({
        where: { conversaId: conversa.id, status: { in: ['pendente', 'rodando'] } },
        select: { id: true },
      });
      if (emCurso) return;

      await tx.turns.create({
        data: {
          conversaId: conversa.id,
          trigger: 'nudge',
          status: 'pendente',
          runAt: agora,
          createdAt: agora,
          updatedAt: agora,
        },
      });
      await tx.conversas.update({
        where: { id: conversa.id },
        data: { nudgesEnviados: conversa.nudgesEnviados + 1, dataUltimoNudge: agora, updatedAt: agora },
      });
      await enfileirarTurno(tx, conversa.id, agora);
    });
  }
}
