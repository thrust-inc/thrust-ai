// Tool responder, no DOMAIN: grava a mensagem do agente como pendente e enfileira o envio,
// conferindo o dono do turno, a mensagem nova do lead e a regra de envio na mesma transação.
import type { Db, Relogio } from '../base/index.ts';
import { LIMITES_INTERATIVA, type OpcoesEnviadas } from '../atendimento/index.ts';
import { comoDono, ErroTurnoSubstituido, type TurnoEmCurso } from '../turnos/index.ts';
import { enfileirarEnvio, iniciativaDoTrigger, validarEnvio } from '../saida/index.ts';
import { substituirSeChegouNova } from './substituicao.ts';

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
  | 'fora_do_modelo'
  | 'indicacao_nao_permitida'
  | 'parametro_invalido';

export type ErroTool = { ok: false; codigo: CodigoErroTool; orientacao: string };

const ORIENTACAO: Record<'janela_fechada' | 'opt_out', string> = {
  janela_fechada: 'A janela de 24 horas está fechada: não dá para enviar texto livre ao lead.',
  opt_out: 'O lead pediu para não receber mensagens iniciadas pela Thrust.',
};

/** `opcoes`: os botões ou a lista de um objetivo, que saem com o texto numa mensagem interativa. */
export type ArgsResponder = { texto: string; opcoes?: OpcoesEnviadas };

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
  if (args.opcoes && texto.length > LIMITES_INTERATIVA.corpo) {
    return {
      ok: false,
      codigo: 'parametro_invalido',
      orientacao: `Com opções, o texto tem até ${LIMITES_INTERATIVA.corpo} caracteres. Encurte a mensagem ou envie sem as opções.`,
    };
  }
  const r = await comoDono(db, turno, relogio, async (tx, turn, agora) => {
    if (await substituirSeChegouNova(tx, turn, agora)) return 'substituido' as const;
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
        ...(args.opcoes ? { opcoes: args.opcoes as unknown as object } : {}),
        status: 'pendente',
        createdAt: agora,
        updatedAt: agora,
      },
      select: { id: true },
    });
    await enfileirarEnvio(tx, mensagem.id);
    return { ok: true, mensagemId: mensagem.id, orientacao: ORIENTACAO_ENVIADA } as const;
  });
  if (r === 'substituido') throw new ErroTurnoSubstituido(turno.turnId);
  return r;
}
