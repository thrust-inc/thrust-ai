// Controle: decide o caminho do turno por regras determinísticas, sem LLM. A ordem é retomar a
// conversa, opt-out por palavra-chave, mensagem pronta de formulário, nome de produto citado por lead
// sem produto, agente pausado, com_humano, formulário que é do especialista, conversa sem modelo de
// atendimento, limite por conversa e, então, o agente.
// Quando pula o agente, o próprio Controle encerra o turno, e o indicador de digitação não sai (A3).
import type { Db, Relogio, Transacao } from '../base/index.ts';
import type { AlvoDigitando } from '../canal/index.ts';
import { comoDono, encerrarTurno, type TurnoDono, type TurnoEmCurso } from '../turnos/index.ts';
import { enfileirarEnvio } from '../saida/index.ts';
import { TEXTOS_FIXOS } from './textos.ts';
import {
  modeloDaConversa,
  reconhecerFormularioDoTurno,
  vincularProdutoCitado,
  type ModelosDeAtendimento,
} from '../atendimento/index.ts';
import { notificarEquipe } from '../efeitos/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { ehConfirmacaoOptOut, ehPalavraChaveOptOut } from './opt-out.ts';

/** Mensagens do lead por hora antes do aviso e da pausa. Padrão a calibrar nas evals. */
export const LIMITE_MENSAGENS_POR_HORA = 30;
const HORA_MS = 3600_000;
/** Por que o Controle passou para a equipe a conversa sem produto, ou de produto sem modelo. */
const MOTIVO_SEM_MODELO = 'sem_modelo_de_atendimento';

export type DecisaoControle =
  | {
      acao: 'agente';
      conversaId: string;
      trigger: TurnoDono['trigger'];
      /** Para o indicador de digitação: a última mensagem do lead neste turno. */
      ultimaMensagemLead: AlvoDigitando | null;
    }
  | { acao: 'pular'; motivo: MotivoPular };

type MotivoPular = 'agente_pausado' | 'com_humano' | 'formulario' | 'sem_modelo' | 'limite_conversa' | 'opt_out';

export type OpcoesControle = {
  /**
   * Chave geral (A51): nenhum turno chega ao portão nem ao agente. A conversa em que o lead escreve
   * passa para a equipe, como no "assumir" do CHAT, e continua com ela quando a chave é desligada.
   */
  agentePausado?: boolean;
  /**
   * Os modelos de atendimento lidos na subida. O agente só atende a conversa cujo produto aponta para
   * um deles: a conversa sem produto, ou de produto sem modelo, passa para a equipe quando o lead
   * escreve. O sistema não deduz o produto: ele vem do anúncio, do formulário ou do nome que o lead cita.
   */
  modelos: ModelosDeAtendimento;
};

export async function controlarTurno(
  db: Db,
  turno: TurnoEmCurso,
  relogio: Relogio,
  opcoes: OpcoesControle,
): Promise<DecisaoControle> {
  return comoDono(db, turno, relogio, async (tx, turn, agora) => {
    const pular = async (motivo: MotivoPular) => {
      await encerrarTurno(tx, turn, { status: 'ok' }, agora);
      return { acao: 'pular', motivo } as const;
    };

    const ultima =
      turn.trigger === 'mensagem_lead'
        ? await tx.mensagens.findFirst({
            where: { turnId: turn.id, direcao: 'entrada' },
            orderBy: [{ dataWhatsapp: 'desc' }, { createdAt: 'desc' }],
            select: { texto: true, waMessageId: true },
          })
        : null;
    if (ultima) await retomarConversa(tx, turn.conversaId, agora);

    const conversa = await tx.conversas.findUniqueOrThrow({
      where: { id: turn.conversaId },
      include: { waAccount: { select: { phoneNumberId: true } } },
    });

    if (ultima?.texto != null) {
      if (conversa.dataPedidoOptOut) {
        if (ehConfirmacaoOptOut(ultima.texto)) {
          await tx.conversas.update({
            where: { id: conversa.id },
            data: {
              status: 'encerrada',
              dataOptOut: agora,
              dataPedidoOptOut: null,
              motivoParada: 'opt_out',
              dataParada: agora,
              updatedAt: agora,
            },
          });
          await enviarAviso(tx, turn, TEXTOS_FIXOS.optOutAplicado, agora);
          return pular('opt_out');
        }
        await tx.conversas.update({ where: { id: conversa.id }, data: { dataPedidoOptOut: null, updatedAt: agora } });
      } else if (ehPalavraChaveOptOut(ultima.texto)) {
        await pedirConfirmacaoOptOut(tx, turn, agora);
        return pular('opt_out');
      }
    }

    // A mensagem pronta de um formulário diz de que produto é a conversa e já traz respostas. Fica
    // registrada antes de qualquer desvio: a conversa que está com a equipe também precisa do produto.
    const formulario = ultima
      ? await reconhecerFormularioDoTurno(tx, turn, opcoes.modelos, relogio)
      : ({ reconhecido: false } as const);
    // O formulário vem antes: só sem ele o nome que o lead cita diz de que produto é a conversa.
    const produtoCitado = ultima && !formulario.reconhecido ? await vincularProdutoCitado(tx, turn, relogio) : false;

    if (opcoes.agentePausado) {
      if (ultima && conversa.status !== 'com_humano') {
        await passarParaEquipe(tx, conversa, agora);
        await registrarEvento(
          tx,
          {
            tipo: 'conversa_assumida',
            entidade: 'Conversas',
            entidadeId: conversa.id,
            ator: 'sistema',
            dados: { motivo: 'agente_pausado' },
          },
          relogio,
        );
      }
      return pular('agente_pausado');
    }

    // Em com_humano, a mensagem já gravada aparece no CHAT, e a equipe responde.
    // A exceção é a que só foi para ela por falta de produto: citado o produto, o agente assume.
    if (conversa.status === 'com_humano') {
      const assume =
        produtoCitado &&
        (await modeloDaConversa(tx, conversa.id, opcoes.modelos)) !== null &&
        (await desfazerPassagemSemProduto(tx, conversa.id, relogio));
      if (!assume) return pular('com_humano');
    }

    if (formulario.reconhecido && formulario.lido.levaAoEspecialista) {
      // O resultado do formulário já é do especialista: a conversa passa sem o agente rodar e sem
      // mensagem ao lead. A equipe lê as respostas na mensagem dele.
      const motivos = formulario.passagens.length ? formulario.passagens : ['formulario'];
      await passarParaEquipe(tx, conversa, agora);
      for (const motivo of motivos) {
        await registrarEvento(
          tx,
          {
            tipo: 'handoff',
            entidade: 'Conversas',
            entidadeId: conversa.id,
            ator: 'sistema',
            dados: { motivo, formulario: formulario.lido.formulario, resultado: formulario.lido.resultado },
          },
          relogio,
        );
      }
      await notificarEquipe(
        tx,
        {
          conversaId: conversa.id,
          tipo: 'handoff',
          payload: { motivo: motivos[0]!, formulario: formulario.lido.formulario },
        },
        relogio,
      );
      return pular('formulario');
    }

    if (!(await modeloDaConversa(tx, conversa.id, opcoes.modelos))) {
      // Sem o lead ter escrito (nudge, envio de visita), não há o que passar: o turno só não roda.
      if (ultima) {
        await passarParaEquipe(tx, conversa, agora);
        await registrarEvento(
          tx,
          {
            tipo: 'conversa_assumida',
            entidade: 'Conversas',
            entidadeId: conversa.id,
            ator: 'sistema',
            dados: { motivo: MOTIVO_SEM_MODELO },
          },
          relogio,
        );
      }
      return pular('sem_modelo');
    }

    if (ultima) {
      const umaHoraAtras = new Date(agora.getTime() - HORA_MS);
      const naHora = await tx.mensagens.count({
        where: { conversaId: conversa.id, direcao: 'entrada', origem: 'lead', createdAt: { gt: umaHoraAtras } },
      });
      if (naHora > LIMITE_MENSAGENS_POR_HORA) {
        const avisado = await tx.mensagens.count({
          where: {
            conversaId: conversa.id,
            origem: 'sistema',
            texto: TEXTOS_FIXOS.limiteConversa,
            createdAt: { gt: umaHoraAtras },
          },
        });
        if (avisado === 0) await enviarAviso(tx, turn, TEXTOS_FIXOS.limiteConversa, agora);
        return pular('limite_conversa');
      }
    }

    return {
      acao: 'agente',
      conversaId: conversa.id,
      trigger: turn.trigger,
      ultimaMensagemLead: ultima?.waMessageId
        ? { phoneNumberId: conversa.waAccount.phoneNumberId, waMessageId: ultima.waMessageId }
        : null,
    };
  });
}

/**
 * Com o agente pausado ou sem modelo de atendimento, a conversa vai para a equipe com os mesmos
 * campos do "assumir" do CHAT: entra na aba Conversas e sai da Triagem (A49).
 */
async function passarParaEquipe(
  tx: Transacao,
  c: { id: string; status: string; dataPrimeiraPassagem: Date | null },
  agora: Date,
): Promise<void> {
  await tx.conversas.update({
    where: { id: c.id },
    data: {
      status: 'com_humano',
      dataPrimeiraPassagem: c.dataPrimeiraPassagem ?? agora,
      dataEnvioTriagem: null,
      updatedAt: agora,
    },
  });
}

/**
 * A conversa que o próprio Controle passou para a equipe por falta de produto volta para o agente,
 * se ninguém da equipe a assumiu nem respondeu desde então. A que foi passada por outro motivo fica.
 * Sem outra passagem antes dessa, a data da primeira sai: ela tiraria a conversa das retomadas.
 */
async function desfazerPassagemSemProduto(tx: Transacao, conversaId: string, relogio: Relogio): Promise<boolean> {
  const passagens = await tx.eventos.findMany({
    where: {
      entidade: 'Conversas',
      entidadeId: conversaId,
      tipo: { in: ['conversa_assumida', 'conversa_devolvida', 'handoff'] },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { tipo: true, ator: true, dados: true, createdAt: true },
  });
  const [ultima, ...anteriores] = passagens;
  const motivo = (ultima?.dados as { motivo?: string } | null | undefined)?.motivo;
  if (ultima?.tipo !== 'conversa_assumida' || ultima.ator !== 'sistema' || motivo !== MOTIVO_SEM_MODELO) return false;
  const respostas = await tx.mensagens.count({
    where: { conversaId, origem: 'humano', createdAt: { gte: ultima.createdAt } },
  });
  if (respostas > 0) return false;
  await tx.conversas.update({
    where: { id: conversaId },
    data: {
      status: 'ativa',
      ...(anteriores.length ? {} : { dataPrimeiraPassagem: null }),
      updatedAt: relogio.agora(),
    },
  });
  await registrarEvento(
    tx,
    {
      tipo: 'conversa_devolvida',
      entidade: 'Conversas',
      entidadeId: conversaId,
      ator: 'sistema',
      dados: { motivo: 'produto_citado' },
    },
    relogio,
  );
  return true;
}

/**
 * retomarConversa: roda em toda mensagem do lead. Zera os nudges, limpa sem_resposta e reabre
 * a conversa encerrada. Uma conversa com_humano continua com_humano.
 */
async function retomarConversa(tx: Transacao, conversaId: string, agora: Date): Promise<void> {
  const c = await tx.conversas.findUniqueOrThrow({ where: { id: conversaId } });
  await tx.conversas.update({
    where: { id: conversaId },
    data: {
      nudgesEnviados: 0,
      ...(c.motivoParada === 'sem_resposta' ? { motivoParada: null, dataParada: null } : {}),
      ...(c.status === 'encerrada' ? { status: 'ativa' } : {}),
      updatedAt: agora,
    },
  });
}

/**
 * Pedido de opt-out (B7), por palavra-chave ou por encerrarConversa: grava dataPedidoOptOut e envia
 * a pergunta fixa. A conversa só é encerrada quando o lead confirma. Com o pedido já pendente, não
 * repete a pergunta. Devolve se pediu agora.
 */
export async function pedirConfirmacaoOptOut(tx: Transacao, turn: TurnoDono, agora: Date): Promise<boolean> {
  const r = await tx.conversas.updateMany({
    where: { id: turn.conversaId, dataPedidoOptOut: null },
    data: { dataPedidoOptOut: agora, updatedAt: agora },
  });
  if (r.count === 0) return false;
  await enviarAviso(tx, turn, TEXTOS_FIXOS.confirmacaoOptOut, agora);
  return true;
}

/** Aviso fixo com origem sistema, na fila de saída como as outras mensagens (A16). */
async function enviarAviso(tx: Transacao, turn: TurnoDono, texto: string, agora: Date): Promise<void> {
  const m = await tx.mensagens.create({
    data: {
      conversaId: turn.conversaId,
      turnId: turn.id,
      direcao: 'saida',
      origem: 'sistema',
      texto,
      status: 'pendente',
      createdAt: agora,
      updatedAt: agora,
    },
    select: { id: true },
  });
  await enfileirarEnvio(tx, m.id);
}
