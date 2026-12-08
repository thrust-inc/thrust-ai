// Limite de taxa das rotas públicas que não passam pelo Better Auth. Usa a mesma tabela do
// limite do login (LimitesTaxa), com chaves próprias, e uma janela fixa: a contagem zera
// quando passa o prazo desde a primeira chamada da janela.
import type { Db, Relogio } from '../base/index.ts';

export type Limite = { chave: string; janelaSeg: number; max: number };
export type ResultadoLimite = { ok: true } | { ok: false; esperaSeg: number };

/**
 * Conta uma chamada e diz se ela cabe no limite. É um comando só, atômico: chamadas ao mesmo
 * tempo não passam do máximo, e funciona no pool em modo transaction.
 */
export async function consumirLimite(db: Db, limite: Limite, relogio: Relogio): Promise<ResultadoLimite> {
  const agora = relogio.agora().getTime();
  const janelaMs = limite.janelaSeg * 1000;
  // ultimaRequisicao guarda o início da janela.
  const { rows } = await db.pool.query<{ contagem: number; inicio: string }>(
    `INSERT INTO "LimitesTaxa" AS l (id, chave, contagem, "ultimaRequisicao")
     VALUES (gen_random_uuid(), $1, 1, $2)
     ON CONFLICT (chave) DO UPDATE SET
       contagem = CASE WHEN l."ultimaRequisicao" <= $2::bigint - $3::bigint THEN 1 ELSE l.contagem + 1 END,
       "ultimaRequisicao" = CASE WHEN l."ultimaRequisicao" <= $2::bigint - $3::bigint THEN $2 ELSE l."ultimaRequisicao" END
     RETURNING contagem, "ultimaRequisicao" AS inicio`,
    [limite.chave, agora, janelaMs],
  );
  const { contagem, inicio } = rows[0]!;
  if (contagem <= limite.max) return { ok: true };
  return { ok: false, esperaSeg: Math.max(1, Math.ceil((Number(inicio) + janelaMs - agora) / 1000)) };
}
