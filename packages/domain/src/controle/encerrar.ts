// Tool encerrarConversa (B7): o único motivo é opt_out, e ele não encerra nada sozinho. O DOMAIN
// envia a mesma pergunta fixa do opt-out por palavra-chave, e a conversa só é encerrada quando o
// lead confirma (controlarTurno).
import type { Db, Relogio } from '../base/index.ts';
import type { ErroTool } from '../conversas/index.ts';
import { comoDono, type TurnoEmCurso } from '../turnos/index.ts';
import { pedirConfirmacaoOptOut } from './controle.ts';

export type ArgsEncerrarConversa = { motivo: 'opt_out' };

export async function encerrarConversa(
  db: Db,
  turno: TurnoEmCurso,
  args: ArgsEncerrarConversa,
  relogio: Relogio,
): Promise<{ ok: true; confirmacaoPedida: boolean } | ErroTool> {
  if (args?.motivo !== 'opt_out') {
    return { ok: false, codigo: 'parametro_invalido', orientacao: 'O único motivo aceito é opt_out.' };
  }
  return comoDono(db, turno, relogio, async (tx, turn, agora) => ({
    ok: true as const,
    confirmacaoPedida: await pedirConfirmacaoOptOut(tx, turn, agora),
  }));
}
