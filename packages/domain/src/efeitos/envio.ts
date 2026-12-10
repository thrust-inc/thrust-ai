// Envio dos eventos de EventosMeta à Conversions API (A42, A43). O job lê o evento, decide se ele
// pode sair e grava o que a Meta respondeu. O cliente HTTP fica no adaptador do canal.
import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { MOMENTOS_META } from './efeitos.ts';

/** O que o adaptador precisa para montar o evento de mensagens. */
export type EventoMetaParaEnvio = {
  eventName: string;
  eventTime: Date;
  ctwaClid: string;
  wabaId: string;
  datasetId: string;
};

export type ResultadoEnvioEventoMeta =
  | { status: 'enviado'; resposta: unknown }
  /** A Meta recusou o evento, e repetir não muda a resposta. */
  | { status: 'recusado'; resposta: unknown }
  /** Falha que a Meta diz ser passageira, ou a conexão que não abriu. */
  | { status: 'passageiro'; resposta: unknown }
  /** Sem resposta no prazo: não dá para saber se o evento entrou. */
  | { status: 'incerto' };

export interface EnvioEventosMeta {
  enviar(evento: EventoMetaParaEnvio): Promise<ResultadoEnvioEventoMeta>;
}

/** Por que um evento não sai. Fica em lastResponse, para quem olhar a tabela. */
export type MotivoNaoEnviavel =
  | 'envio_desligado'
  | 'nome_fora_do_funil'
  | 'sem_ctwa_clid'
  | 'conta_sem_conjunto_de_dados'
  | 'evento_antigo'
  | 'opt_out';

/**
 * A Meta recusa a requisição com evento de mais de 7 dias (A42). A folga de uma hora cobre a
 * diferença de relógio e o tempo do envio.
 */
export const IDADE_MAXIMA_EVENTO_MS = 7 * 24 * 3_600_000 - 3_600_000;

const NOMES_DE_MENSAGENS: ReadonlySet<string> = new Set(Object.values(MOMENTOS_META));
const json = (v: unknown) => (v ?? null) as Prisma.InputJsonValue;

export type DepsEnvioEventoMeta = {
  /** Nulo quando o worker não tem o canal real: nada sai. */
  meta: EnvioEventosMeta | null;
  relogio: Relogio;
  /** A fila não vai tentar de novo: a falha passageira fica gravada como erro em vez de lançar. */
  ultimaTentativa?: boolean;
};

/**
 * Envia um evento pendente. O conjunto de dados é o da conta do WhatsApp da conversa: a conta sem
 * conjunto, como a do simulador, não envia nada, e assim conversa de teste não chega à Meta. O
 * opt-out é conferido aqui, na hora do envio. O envio sem resposta não é repetido, porque a Meta
 * não remove evento de mensagens repetido.
 */
export async function enviarEventoMeta(
  db: Db,
  eventoId: string,
  deps: DepsEnvioEventoMeta,
): Promise<{ resultado: 'enviado' | 'nao_enviavel' | 'erro' | 'ignorado' }> {
  const cliente = db.cliente(CTX_SISTEMA);
  const agora = deps.relogio.agora();
  const evento = await cliente.eventosMeta.findUnique({
    where: { id: eventoId },
    select: {
      id: true,
      status: true,
      eventName: true,
      eventTime: true,
      atribuicao: { select: { ctwaClid: true } },
      conversa: { select: { motivoParada: true, waAccount: { select: { wabaId: true, datasetId: true } } } },
    },
  });
  if (!evento || evento.status !== 'pendente') return { resultado: 'ignorado' };

  const gravar = async (status: 'enviado' | 'erro' | 'nao_enviavel', lastResponse: unknown) => {
    // Só a linha ainda pendente muda: outro worker pode ter concluído o envio.
    await cliente.eventosMeta.updateMany({
      where: { id: evento.id, status: 'pendente' },
      data: { status, lastResponse: json(lastResponse), updatedAt: agora },
    });
    return { resultado: status };
  };
  const naoEnviavel = (motivo: MotivoNaoEnviavel) => gravar('nao_enviavel', { motivo });

  const { ctwaClid } = evento.atribuicao;
  const { wabaId, datasetId } = evento.conversa.waAccount;
  if (!deps.meta) return naoEnviavel('envio_desligado');
  if (!NOMES_DE_MENSAGENS.has(evento.eventName)) return naoEnviavel('nome_fora_do_funil');
  if (!ctwaClid) return naoEnviavel('sem_ctwa_clid');
  if (!datasetId) return naoEnviavel('conta_sem_conjunto_de_dados');
  if (evento.conversa.motivoParada === 'opt_out') return naoEnviavel('opt_out');
  if (agora.getTime() - evento.eventTime.getTime() > IDADE_MAXIMA_EVENTO_MS) return naoEnviavel('evento_antigo');

  const r = await deps.meta.enviar({
    eventName: evento.eventName,
    eventTime: evento.eventTime,
    ctwaClid,
    wabaId,
    datasetId,
  });
  if (r.status === 'enviado') return gravar('enviado', r.resposta);
  if (r.status === 'recusado') return gravar('erro', r.resposta);
  if (r.status === 'incerto') return gravar('erro', { motivo: 'sem_resposta' });
  if (deps.ultimaTentativa) return gravar('erro', r.resposta ?? { motivo: 'falha_passageira' });
  throw new Error(`envio do evento ${evento.id} à Meta: falha passageira`);
}
