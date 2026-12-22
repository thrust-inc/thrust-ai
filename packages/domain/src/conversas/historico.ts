import type { Db } from '../base/index.ts';
import { CTX_SISTEMA } from '../base/index.ts';

/** Tamanho máximo de uma mensagem que vai ao modelo. A mensagem é gravada inteira. */
export const LIMITE_CARACTERES_MENSAGEM = 2000;
/** Mensagens do histórico no contexto do turno (A14). */
export const LIMITE_HISTORICO = 40;

export type MensagemHistorico = {
  id: string;
  direcao: 'entrada' | 'saida';
  origem: 'lead' | 'agente' | 'template' | 'fallback' | 'humano' | 'sistema';
  texto: string | null;
  /** Horário do WhatsApp na entrada; horário de criação na saída. */
  data: Date;
  /** Saída incerta, falhou ou com entrega recusada: o turno seguinte pode repetir o conteúdo. */
  possivelmenteNaoEntregue: boolean;
};

/**
 * Histórico que o turno usa: as últimas mensagens, na ordem do WhatsApp, com o texto cortado
 * no limite e as saídas incerta e falhou marcadas. Mensagens internas ficam de fora.
 */
export async function obterHistoricoConversa(
  db: Db,
  conversaId: string,
  limite = LIMITE_HISTORICO,
): Promise<MensagemHistorico[]> {
  const linhas = await db.cliente(CTX_SISTEMA).mensagens.findMany({
    where: { conversaId, interna: false },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limite,
    select: {
      id: true,
      direcao: true,
      origem: true,
      texto: true,
      opcoes: true,
      opcaoId: true,
      status: true,
      statusEntrega: true,
      dataWhatsapp: true,
      createdAt: true,
    },
  });
  return linhas
    .map((m) => ({
      id: m.id,
      direcao: m.direcao,
      origem: m.origem,
      texto: m.texto === null ? null : m.texto.slice(0, LIMITE_CARACTERES_MENSAGEM) + notaDasOpcoes(m),
      data: m.dataWhatsapp ?? m.createdAt,
      possivelmenteNaoEntregue: m.status === 'incerta' || m.status === 'falhou' || m.statusEntrega === 'falhou',
      criadaEm: m.createdAt,
    }))
    .sort((a, b) => a.data.getTime() - b.data.getTime() || a.criadaEm.getTime() - b.criadaEm.getTime())
    .map(({ criadaEm: _, ...m }) => m);
}

/**
 * O modelo vê o que o lead viu: as opções que saíram com a mensagem e, na resposta, que ele tocou
 * numa delas em vez de escrever.
 */
function notaDasOpcoes(m: { opcoes: unknown; opcaoId: string | null }): string {
  const enviadas = m.opcoes as { formato?: string; itens?: { rotulo: string }[] } | null;
  if (enviadas?.itens?.length) {
    const formato = enviadas.formato === 'lista' ? 'numa lista' : 'em botões';
    return `\n[opções enviadas ${formato}: ${enviadas.itens.map((i) => i.rotulo).join(' | ')}]`;
  }
  return m.opcaoId ? '\n[o lead tocou nesta opção]' : '';
}

export type ConsultaHistorico = {
  callId: string;
  tool: string;
  args: unknown;
  result: unknown;
  /** Quando a chamada foi registrada: depois da mensagem do lead e antes da resposta do turno. */
  data: Date;
};

/**
 * Chamadas de tool de leitura dos turnos anteriores, com o resultado, na ordem em que aconteceram
 * (A28). O histórico de mensagens guarda o que o agente disse, e não de onde veio: sem a consulta à
 * vista, o modelo toma por improviso um fato que ele mesmo leu do catálogo e o desmente.
 * Quem chama escolhe as tools; `desde` acompanha o corte do histórico, e `excetoTurnId` tira o
 * turno em curso, que o runtime já leva na entrada.
 */
export async function obterConsultasConversa(
  db: Db,
  conversaId: string,
  filtro: { tools: readonly string[]; desde?: Date; excetoTurnId?: string },
): Promise<ConsultaHistorico[]> {
  const linhas = await db.cliente(CTX_SISTEMA).toolCalls.findMany({
    where: {
      turn: { conversaId },
      tool: { in: [...filtro.tools] },
      ...(filtro.excetoTurnId ? { turnId: { not: filtro.excetoTurnId } } : {}),
      ...(filtro.desde ? { createdAt: { gte: filtro.desde } } : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { callId: true, tool: true, args: true, result: true, createdAt: true },
  });
  return linhas
    .filter((c) => c.result !== null)
    .map((c) => ({ callId: c.callId, tool: c.tool, args: c.args, result: c.result, data: c.createdAt }));
}
