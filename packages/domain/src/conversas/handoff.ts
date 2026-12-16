// Tool transferirParaHumano: a conversa vai para com_humano, com o Evento, o aviso à equipe e a
// mensagem ao lead na mesma transação. Pedido do lead (pediu_humano) só para lead qualificado em
// pelo menos um produto; reclamação ou irritação passa sem requisito.
//
// A mensagem ao lead é parte da passagem (A39): como chamada separada de responder, o turno
// terminava sem erro quando o modelo não a fazia, e o lead ficava sem saber que a equipe assumiu.
import type { Db, Relogio } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { notificarEquipe } from '../efeitos/index.ts';
import { enfileirarEnvio, iniciativaDoTrigger, validarEnvio } from '../saida/index.ts';
import { comoDono, type TurnoEmCurso } from '../turnos/index.ts';
import { LIMITE_TEXTO_RESPOSTA, type ErroTool } from './responder.ts';

export type ArgsTransferir = {
  motivo: 'pediu_humano' | 'reclamacao';
  /** O que o lead lê na passagem: alguém da equipe assume, e ele aguarda. */
  mensagem: string;
};
const MOTIVOS = new Set(['pediu_humano', 'reclamacao']);

export const ORIENTACAO_PASSAGEM = {
  enviada:
    'Conversa passada para a equipe, e a mensagem foi enviada ao lead. Não chame responder nem repita o aviso: termine o turno.',
  naoEnviada:
    'Conversa passada para a equipe. A mensagem não foi enviada, porque não dá para escrever ao lead agora. Não chame responder: termine o turno.',
} as const;

export async function transferirParaHumano(
  db: Db,
  turno: TurnoEmCurso,
  args: ArgsTransferir,
  relogio: Relogio,
): Promise<{ ok: true; mensagemEnviada: boolean; orientacao: string } | ErroTool> {
  if (!MOTIVOS.has(args?.motivo)) {
    return { ok: false, codigo: 'parametro_invalido', orientacao: 'O motivo é pediu_humano ou reclamacao.' };
  }
  const mensagem = typeof args.mensagem === 'string' ? args.mensagem.trim() : '';
  if (!mensagem || mensagem.length > LIMITE_TEXTO_RESPOSTA) {
    return {
      ok: false,
      codigo: 'parametro_invalido',
      orientacao: `A conversa não foi passada: informe em mensagem o que o lead vai ler (alguém da equipe assume a conversa, e ele aguarda), com até ${LIMITE_TEXTO_RESPOSTA} caracteres.`,
    };
  }
  return comoDono(db, turno, relogio, async (tx, turn, agora) => {
    const conversa = await tx.conversas.findUniqueOrThrow({ where: { id: turn.conversaId } });
    if (args.motivo === 'pediu_humano') {
      const qualificado = await tx.qualificacoes.findFirst({
        where: { leadId: conversa.leadId, status: 'qualificado' },
        select: { id: true },
      });
      if (!qualificado) {
        return {
          ok: false,
          codigo: 'nao_qualificado',
          orientacao:
            'O lead ainda não está qualificado: explique que precisa de algumas informações para encaminhar e faça a próxima pergunta que falta.',
        } satisfies ErroTool;
      }
    }
    await tx.conversas.update({
      where: { id: turn.conversaId },
      data: {
        status: 'com_humano',
        dataPrimeiraPassagem: conversa.dataPrimeiraPassagem ?? agora,
        // A conversa que vai para a equipe sai da Triagem (A49).
        dataEnvioTriagem: null,
        updatedAt: agora,
      },
    });
    await registrarEvento(
      tx,
      {
        tipo: 'handoff',
        entidade: 'Conversas',
        entidadeId: turn.conversaId,
        ator: 'agente',
        dados: { motivo: args.motivo },
      },
      relogio,
    );
    await notificarEquipe(
      tx,
      { conversaId: turn.conversaId, tipo: 'handoff', payload: { motivo: args.motivo } },
      relogio,
    );
    // A janela fechada ou o opt-out não seguram a passagem: só a mensagem deixa de sair.
    if (!validarEnvio(conversa, iniciativaDoTrigger(turn.trigger), agora).ok) {
      return { ok: true as const, mensagemEnviada: false, orientacao: ORIENTACAO_PASSAGEM.naoEnviada };
    }
    const enviada = await tx.mensagens.create({
      data: {
        conversaId: turn.conversaId,
        turnId: turn.id,
        direcao: 'saida',
        origem: 'agente',
        texto: mensagem,
        status: 'pendente',
        createdAt: agora,
        updatedAt: agora,
      },
      select: { id: true },
    });
    await enfileirarEnvio(tx, enviada.id);
    return { ok: true as const, mensagemEnviada: true, orientacao: ORIENTACAO_PASSAGEM.enviada };
  });
}
