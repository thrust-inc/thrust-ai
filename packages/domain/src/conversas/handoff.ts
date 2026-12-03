// Tool transferirParaHumano: a conversa vai para com_humano, com o Evento e o aviso à equipe na
// mesma transação. Pedido do lead (pediu_humano) só para lead qualificado em pelo menos um produto;
// reclamação ou irritação passa sem requisito.
import type { Db, Relogio } from '../base/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { notificarEquipe } from '../efeitos/index.ts';
import { comoDono, type TurnoEmCurso } from '../turnos/index.ts';
import type { ErroTool } from './responder.ts';

export type ArgsTransferir = { motivo: 'pediu_humano' | 'reclamacao' };
const MOTIVOS = new Set(['pediu_humano', 'reclamacao']);

export async function transferirParaHumano(
  db: Db,
  turno: TurnoEmCurso,
  args: ArgsTransferir,
  relogio: Relogio,
): Promise<{ ok: true } | ErroTool> {
  if (!MOTIVOS.has(args?.motivo)) {
    return { ok: false, codigo: 'parametro_invalido', orientacao: 'O motivo é pediu_humano ou reclamacao.' };
  }
  return comoDono(db, turno, relogio, async (tx, turn, agora) => {
    const conversa = await tx.conversas.findUniqueOrThrow({ where: { id: turn.conversaId }, select: { leadId: true } });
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
    await tx.conversas.update({ where: { id: turn.conversaId }, data: { status: 'com_humano', updatedAt: agora } });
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
    return { ok: true as const };
  });
}
