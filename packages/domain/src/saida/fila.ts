import type { Transacao } from '../base/index.ts';
import { enfileirar, PRIORIDADE } from '../fila/index.ts';

/** Um job enviarMensagem por mensagem; a SAÍDA pega a pendente mais antiga da conversa (A1). */
export async function enfileirarEnvio(tx: Transacao, mensagemId: string, runAt?: Date): Promise<void> {
  await enfileirar(tx, 'enviarMensagem', { mensagemId }, { prioridade: PRIORIDADE.lead, runAt });
}
