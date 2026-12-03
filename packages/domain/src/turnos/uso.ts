// Gasto com o modelo num Turn: tokens e custo de cada ida ao modelo, somados assim que a resposta
// chega. A chamada já foi paga mesmo que o turno seja perdido, substituído ou cancelado depois.
import { CTX_AGENTE, type Db } from '../base/index.ts';

export type UsoTurno = {
  tokens: number;
  /** Custo em US$. */
  custo: number;
  modelo: string;
  promptVersion: string;
};

/**
 * Soma o gasto de uma ida ao modelo no Turn. Não confere o dono: um worker que perdeu o turno
 * também pagou a chamada. Soma em vez de gravar por cima, para não apagar o que outra tentativa
 * já gravou no mesmo Turn. Não mexe em updatedAt, que ordena os turnos terminados da conversa.
 */
export async function somarUsoTurno(db: Db, turnId: string, uso: UsoTurno): Promise<void> {
  await db.cliente(CTX_AGENTE).$executeRaw`
    UPDATE "Turns"
       SET tokens = COALESCE(tokens, 0) + ${uso.tokens}::int,
           cost = COALESCE(cost, 0) + ${uso.custo}::numeric,
           modelo = ${uso.modelo},
           "promptVersion" = ${uso.promptVersion}
     WHERE id = ${turnId}::uuid`;
}
