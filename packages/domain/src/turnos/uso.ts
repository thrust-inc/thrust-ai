// Tokens gastos com o modelo num Turn: os de cada ida ao modelo, somados assim que a resposta
// chega. A chamada já foi paga mesmo que o turno seja perdido, substituído ou cancelado depois.
import { CTX_AGENTE, type Db } from '../base/index.ts';

/** Os tokens de cache, lidos e gravados, são parte de tokensEntrada, como a OpenAI conta. */
export type UsoTurno = {
  tokensEntrada: number;
  tokensSaida: number;
  tokensCacheLido: number;
  tokensCacheGravado: number;
  modelo: string;
  promptVersion: string;
};

/**
 * Soma os tokens de uma ida ao modelo no Turn. Não confere o dono: um worker que perdeu o turno
 * também pagou a chamada. Soma em vez de gravar por cima, para não apagar o que outra tentativa
 * já gravou no mesmo Turn. Não mexe em updatedAt, que ordena os turnos terminados da conversa.
 */
export async function somarUsoTurno(db: Db, turnId: string, uso: UsoTurno): Promise<void> {
  await db.cliente(CTX_AGENTE).$executeRaw`
    UPDATE "Turns"
       SET "tokensEntrada" = COALESCE("tokensEntrada", 0) + ${uso.tokensEntrada}::int,
           "tokensSaida" = COALESCE("tokensSaida", 0) + ${uso.tokensSaida}::int,
           "tokensCacheLido" = COALESCE("tokensCacheLido", 0) + ${uso.tokensCacheLido}::int,
           "tokensCacheGravado" = COALESCE("tokensCacheGravado", 0) + ${uso.tokensCacheGravado}::int,
           modelo = ${uso.modelo},
           "promptVersion" = ${uso.promptVersion}
     WHERE id = ${turnId}::uuid`;
}
