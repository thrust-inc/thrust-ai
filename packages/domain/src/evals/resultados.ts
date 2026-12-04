// Execuções e resultados das evals. Tabelas globais, sem tenantId: a eval é do sistema.
// Os tokens de cada resultado são somados à execução na mesma transação, para o total bater
// com os resultados gravados mesmo quando a execução cai no meio.
import type { Db, Relogio } from '../base/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';

export type NovaExecucaoEval = {
  promptVersion: string;
  modelo: string;
  modeloJuiz: string;
  commit: string;
  rodadaPor: string;
  repeticoes: number;
};

export type TokensEval = {
  entrada: number;
  saida: number;
  cacheLido: number;
  cacheGravado: number;
  entradaJuiz: number;
  saidaJuiz: number;
};

export type NovoResultadoEval = {
  suite: string;
  caso: string;
  produto: string;
  repeticao: number;
  passou: boolean;
  conversa: unknown;
  verificacoes: unknown;
  estadoFinal?: unknown;
  erro?: string;
  tokens: TokensEval;
};

export type ResultadoEval = Omit<NovoResultadoEval, 'estadoFinal' | 'erro'> & {
  estadoFinal: unknown;
  erro: string | null;
};

export type ExecucaoEval = NovaExecucaoEval & {
  id: string;
  iniciadaEm: Date;
  terminadaEm: Date | null;
  tokens: TokensEval;
  resultados: ResultadoEval[];
};

const json = (v: unknown) => v as Prisma.InputJsonValue;

export async function iniciarExecucaoEval(db: Db, e: NovaExecucaoEval, relogio: Relogio): Promise<string> {
  const { id } = await db.cliente().execucoesEval.create({
    data: { ...e, iniciadaEm: relogio.agora() },
    select: { id: true },
  });
  return id;
}

export async function registrarResultadoEval(db: Db, execucaoId: string, r: NovoResultadoEval): Promise<void> {
  const { tokens: t } = r;
  await db.cliente().$transaction(async (tx) => {
    await tx.resultadosEval.create({
      data: {
        execucaoId,
        suite: r.suite,
        caso: r.caso,
        produto: r.produto,
        repeticao: r.repeticao,
        passou: r.passou,
        conversa: json(r.conversa),
        verificacoes: json(r.verificacoes),
        ...(r.estadoFinal === undefined ? {} : { estadoFinal: json(r.estadoFinal) }),
        ...(r.erro === undefined ? {} : { erro: r.erro }),
        tokensEntrada: t.entrada,
        tokensSaida: t.saida,
        tokensCacheLido: t.cacheLido,
        tokensCacheGravado: t.cacheGravado,
        tokensEntradaJuiz: t.entradaJuiz,
        tokensSaidaJuiz: t.saidaJuiz,
      },
    });
    await tx.execucoesEval.update({
      where: { id: execucaoId },
      data: {
        tokensEntrada: { increment: t.entrada },
        tokensSaida: { increment: t.saida },
        tokensCacheLido: { increment: t.cacheLido },
        tokensCacheGravado: { increment: t.cacheGravado },
        tokensEntradaJuiz: { increment: t.entradaJuiz },
        tokensSaidaJuiz: { increment: t.saidaJuiz },
      },
    });
  });
}

export async function finalizarExecucaoEval(db: Db, execucaoId: string, relogio: Relogio): Promise<void> {
  await db.cliente().execucoesEval.update({ where: { id: execucaoId }, data: { terminadaEm: relogio.agora() } });
}

const COM_RESULTADOS = { resultados: { orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }] } };

/** As últimas execuções, da mais recente para a mais antiga, com os resultados em ordem de gravação. */
export async function ultimasExecucoesEval(db: Db, quantas: number): Promise<ExecucaoEval[]> {
  const linhas = await db.cliente().execucoesEval.findMany({
    orderBy: [{ iniciadaEm: 'desc' }, { id: 'desc' }],
    take: quantas,
    include: COM_RESULTADOS,
  });
  return linhas.map(paraExecucao);
}

/**
 * Uma execução, ou a última sem id, e a que começou antes dela, para o relatório comparar.
 * Execução que não existe volta vazia.
 */
export async function execucaoEvalComAnterior(
  db: Db,
  id?: string,
): Promise<{ execucao?: ExecucaoEval; anterior?: ExecucaoEval }> {
  const cliente = db.cliente();
  const linha = id
    ? await cliente.execucoesEval.findUnique({ where: { id }, include: COM_RESULTADOS })
    : await cliente.execucoesEval.findFirst({
        orderBy: [{ iniciadaEm: 'desc' }, { id: 'desc' }],
        include: COM_RESULTADOS,
      });
  if (!linha) return {};
  const antes = await cliente.execucoesEval.findFirst({
    where: { OR: [{ iniciadaEm: { lt: linha.iniciadaEm } }, { iniciadaEm: linha.iniciadaEm, id: { lt: linha.id } }] },
    orderBy: [{ iniciadaEm: 'desc' }, { id: 'desc' }],
    include: COM_RESULTADOS,
  });
  return { execucao: paraExecucao(linha), ...(antes ? { anterior: paraExecucao(antes) } : {}) };
}

type LinhaExecucao = NonNullable<Awaited<ReturnType<ReturnType<Db['cliente']>['execucoesEval']['findFirst']>>> & {
  resultados: NonNullable<Awaited<ReturnType<ReturnType<Db['cliente']>['resultadosEval']['findFirst']>>>[];
};

function paraExecucao(e: LinhaExecucao): ExecucaoEval {
  return {
    id: e.id,
    promptVersion: e.promptVersion,
    modelo: e.modelo,
    modeloJuiz: e.modeloJuiz,
    commit: e.commit,
    rodadaPor: e.rodadaPor,
    repeticoes: e.repeticoes,
    iniciadaEm: e.iniciadaEm,
    terminadaEm: e.terminadaEm,
    tokens: {
      entrada: e.tokensEntrada,
      saida: e.tokensSaida,
      cacheLido: e.tokensCacheLido,
      cacheGravado: e.tokensCacheGravado,
      entradaJuiz: e.tokensEntradaJuiz,
      saidaJuiz: e.tokensSaidaJuiz,
    },
    resultados: e.resultados.map((r) => ({
      suite: r.suite,
      caso: r.caso,
      produto: r.produto,
      repeticao: r.repeticao,
      passou: r.passou,
      conversa: r.conversa,
      verificacoes: r.verificacoes,
      estadoFinal: r.estadoFinal,
      erro: r.erro,
      tokens: {
        entrada: r.tokensEntrada,
        saida: r.tokensSaida,
        cacheLido: r.tokensCacheLido,
        cacheGravado: r.tokensCacheGravado,
        entradaJuiz: r.tokensEntradaJuiz,
        saidaJuiz: r.tokensSaidaJuiz,
      },
    })),
  };
}
