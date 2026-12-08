// Debounce da ENTRADA: mensagens em sequência curta viram um único turno.
import type { Transacao } from '../base/index.ts';
import { desfazerEnvioDeVisita } from '../agendador/index.ts';
import { enfileirar, PRIORIDADE } from '../fila/index.ts';

/** Espera depois de cada mensagem do lead. Padrão a calibrar nas evals. */
export const DEBOUNCE_MS = 5_000;
/** Teto da espera, contado da primeira mensagem do Turn pendente. */
export const TETO_DEBOUNCE_MS = 20_000;

export const jobKeyTurno = (conversaId: string) => `rodarTurno:${conversaId}`;

/**
 * Cria o Turn pendente da conversa ou adia o que existe: runAt = max(runAt, agora + 5 s),
 * sem passar de 20 s depois da primeira mensagem. Um Turn pendente de sistema (nudge, envio
 * de visita) vira mensagem_lead: a mensagem do lead prevalece (A2).
 * Enfileira rodarTurno com o job_key da conversa, e o Graphile mantém um job pendente por conversa.
 * Precisa da conversa travada.
 */
export async function criarOuAdiarTurn(tx: Transacao, conversaId: string, agora: Date): Promise<{ id: string }> {
  const pendente = await tx.turns.findFirst({ where: { conversaId, status: 'pendente' } });
  const desejado = new Date(agora.getTime() + DEBOUNCE_MS);
  let turn: { id: string; runAt: Date };
  if (!pendente) {
    turn = await tx.turns.create({
      data: {
        conversaId,
        trigger: 'mensagem_lead',
        status: 'pendente',
        runAt: desejado,
        primeiraMensagemEm: agora,
        createdAt: agora,
        updatedAt: agora,
      },
      select: { id: true, runAt: true },
    });
  } else {
    // O envio de visita descartado fica com a marca vazia, e o Agendador o calcula de novo (A2).
    await desfazerEnvioDeVisita(tx, pendente, agora);
    const primeira = pendente.trigger === 'mensagem_lead' ? (pendente.primeiraMensagemEm ?? agora) : agora;
    const teto = primeira.getTime() + TETO_DEBOUNCE_MS;
    const runAt = new Date(Math.min(Math.max(pendente.runAt.getTime(), desejado.getTime()), teto));
    turn = await tx.turns.update({
      where: { id: pendente.id },
      data: { trigger: 'mensagem_lead', visitaId: null, primeiraMensagemEm: primeira, runAt, updatedAt: agora },
      select: { id: true, runAt: true },
    });
  }
  await enfileirarTurno(tx, conversaId, turn.runAt);
  return turn;
}

/** Job rodarTurno da conversa, com o job_key que mantém um só pendente. */
export async function enfileirarTurno(tx: Transacao, conversaId: string, runAt: Date): Promise<void> {
  await enfileirar(
    tx,
    'rodarTurno',
    { conversaId },
    { runAt, jobKey: jobKeyTurno(conversaId), jobKeyMode: 'replace', prioridade: PRIORIDADE.lead },
  );
}
