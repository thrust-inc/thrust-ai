// Tool responder, no DOMAIN: grava a mensagem do agente como pendente e enfileira o envio,
// conferindo o dono do turno, a mensagem nova do lead e a regra de envio na mesma transação.
import type { Db, Relogio, Transacao } from '../base/index.ts';
import { marcarConversaReal } from '../efeitos/index.ts';
import { comoDono, enfileirarPendente, ErroTurnoSubstituido, type TurnoEmCurso } from '../turnos/index.ts';
import { enfileirarEnvio, iniciativaDoTrigger, validarEnvio } from '../saida/index.ts';

/** Tamanho máximo de uma mensagem de texto do WhatsApp. */
export const LIMITE_TEXTO_RESPOSTA = 4096;

/** Códigos de erro das tools, devolvidos ao modelo com uma orientação curta. */
export type CodigoErroTool =
  | 'janela_fechada'
  | 'opt_out'
  | 'nao_qualificado'
  | 'horario_indisponivel'
  | 'visita_nao_encontrada'
  | 'fora_do_horario'
  | 'fora_de_ordem'
  | 'assunto_reservado'
  | 'indicacao_nao_permitida'
  | 'parametro_invalido';

export type ErroTool = { ok: false; codigo: CodigoErroTool; orientacao: string };

const ORIENTACAO: Record<'janela_fechada' | 'opt_out', string> = {
  janela_fechada: 'A janela de 24 horas está fechada: não dá para enviar texto livre ao lead.',
  opt_out: 'O lead pediu para não receber mensagens iniciadas pela Thrust.',
};

/**
 * conversaReal (A45): o julgamento do agente sobre a conversa até aqui. Só vale no turno em que o
 * lead escreveu; sem ele, a marca da conversa fica como está. O false não apaga a marca gravada no
 * próprio turno, que pode ter vindo da qualificação ou da visita agendada (A47).
 */
export type ArgsResponder = { texto: string; categoria?: string; conversaReal?: boolean };

/**
 * Sem essa orientação, o modelo não sabia que a mensagem já tinha chegado ao lead: mandava outra
 * versão dela ou chamava responder vazio para encerrar (A27, visto nas evals).
 */
export const ORIENTACAO_ENVIADA =
  'Mensagem enviada ao lead. Não repita a mensagem nem a pergunta. Se não falta registrar nada, termine o turno sem chamar mais nenhuma tool.';

/**
 * Lança ErroTurnoPerdido (nada gravado) ou ErroTurnoSubstituido (o turno terminou porque chegou
 * mensagem nova do lead). Depois de dois descartes seguidos na conversa, a resposta sai mesmo assim.
 */
export async function responder(
  db: Db,
  turno: TurnoEmCurso,
  args: ArgsResponder,
  relogio: Relogio,
): Promise<{ ok: true; mensagemId: string; orientacao: string } | ErroTool> {
  const texto = typeof args.texto === 'string' ? args.texto.trim() : '';
  if (!texto || texto.length > LIMITE_TEXTO_RESPOSTA) {
    return {
      ok: false,
      codigo: 'parametro_invalido',
      orientacao: `O texto precisa ter entre 1 e ${LIMITE_TEXTO_RESPOSTA} caracteres.`,
    };
  }
  const r = await comoDono(db, turno, relogio, async (tx, turn, agora) => {
    const chegouNova = await tx.mensagens.findFirst({
      where: { conversaId: turn.conversaId, direcao: 'entrada', createdAt: { gt: turn.startedAt } },
      select: { id: true },
    });
    if (chegouNova && !(await doisDescartesSeguidos(tx, turn.conversaId, turn.id))) {
      await tx.turns.update({
        where: { id: turn.id },
        data: { status: 'substituido', lockedUntil: null, updatedAt: agora },
      });
      await enfileirarPendente(tx, turn.conversaId);
      return 'substituido' as const;
    }
    const conversa = await tx.conversas.findUniqueOrThrow({ where: { id: turn.conversaId } });
    const validacao = validarEnvio(conversa, iniciativaDoTrigger(turn.trigger), agora);
    if (!validacao.ok) {
      return { ok: false, codigo: validacao.codigo, orientacao: ORIENTACAO[validacao.codigo] } satisfies ErroTool;
    }
    const mensagem = await tx.mensagens.create({
      data: {
        conversaId: turn.conversaId,
        turnId: turn.id,
        direcao: 'saida',
        origem: 'agente',
        texto,
        status: 'pendente',
        createdAt: agora,
        updatedAt: agora,
      },
      select: { id: true },
    });
    await enfileirarEnvio(tx, mensagem.id);
    // No nudge e nos envios de visita o lead não disse nada novo: a marca não muda (A45).
    if (turn.trigger === 'mensagem_lead' && args.conversaReal === true) {
      if (!conversa.conversaReal || !conversa.dataConversaReal) await marcarConversaReal(tx, conversa.id, relogio);
    } else if (turn.trigger === 'mensagem_lead' && args.conversaReal === false) {
      if (conversa.conversaReal && conversa.turnoConversaReal !== turn.id) {
        await tx.conversas.update({ where: { id: conversa.id }, data: { conversaReal: false, updatedAt: agora } });
      }
    }
    return { ok: true, mensagemId: mensagem.id, orientacao: ORIENTACAO_ENVIADA } as const;
  });
  if (r === 'substituido') throw new ErroTurnoSubstituido(turno.turnId);
  return r;
}

/** Os dois últimos turnos terminados da conversa foram descartados por mensagem nova. */
async function doisDescartesSeguidos(tx: Transacao, conversaId: string, turnId: string): Promise<boolean> {
  const ultimos = await tx.turns.findMany({
    where: { conversaId, id: { not: turnId }, status: { in: ['ok', 'falhou', 'substituido'] } },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: 2,
    select: { status: true },
  });
  return ultimos.length === 2 && ultimos.every((t) => t.status === 'substituido');
}
