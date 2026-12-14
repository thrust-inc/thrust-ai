// Portão de triagem (A46) no turno: o DOMAIN lê a conversa, a regra decide o que dá, o verificador lê
// o resto, e o DOMAIN grava. O verificador é um modelo pequeno, sem catálogo nem histórico.
import {
  aplicarPortao,
  lerPortao,
  somarUsoPortao,
  type Db,
  type FimDoPortao,
  type LeituraPortao,
  type PedidoPortao,
  type Relogio,
  type TurnoEmCurso,
} from '@thrust/domain';

export type PedidoVerificador = PedidoPortao;
/** O que o verificador leu. O nome ainda não foi conferido com o que o lead escreveu: o DOMAIN confere. */
export type LeituraDoVerificador = LeituraPortao;
export type UsoVerificador = { tokensEntrada: number; tokensSaida: number };

export interface Verificador {
  readonly nome: string;
  verificar(
    pedido: PedidoVerificador,
    opcoes: { signal?: AbortSignal },
  ): Promise<{ leitura: LeituraDoVerificador; uso: UsoVerificador }>;
}

/** O turno inteiro tem 55 s, e o agente ainda pode rodar nele. */
export const PRAZO_VERIFICADOR_MS = 8_000;

/** `agente` quando o turno continua. Nos outros casos o DOMAIN já encerrou o turno. */
export async function passarPeloPortao(
  deps: { db: Db; relogio: Relogio; verificador?: Verificador; avisar?: (aviso: string) => void },
  turno: TurnoEmCurso,
  opcoes: { signal?: AbortSignal } = {},
): Promise<FimDoPortao> {
  const { db, relogio } = deps;
  const consulta = await lerPortao(db, turno, relogio);
  if (!consulta) return 'agente';
  const leitura = consulta.porRegra ?? (await verificar(deps, turno, consulta.pedido, opcoes));
  return aplicarPortao(db, turno, consulta.pedido, leitura, relogio);
}

/** Nulo quando o verificador falha ou passa do prazo: o portão abre, e o agente atende. */
async function verificar(
  { db, verificador, avisar }: Parameters<typeof passarPeloPortao>[0],
  turno: TurnoEmCurso,
  pedido: PedidoVerificador,
  { signal }: { signal?: AbortSignal },
): Promise<LeituraPortao | null> {
  const prazo = AbortSignal.timeout(PRAZO_VERIFICADOR_MS);
  try {
    if (!verificador) throw new Error('não configurado');
    const r = await verificador.verificar(pedido, { signal: signal ? AbortSignal.any([signal, prazo]) : prazo });
    await somarUsoPortao(db, turno.turnId, { ...r.uso, modelo: verificador.nome });
    return r.leitura;
  } catch (erro) {
    if (signal?.aborted) throw erro;
    avisar?.(`verificador do portão falhou, turno ${turno.turnId}: ${erro instanceof Error ? erro.message : erro}`);
    return null;
  }
}
