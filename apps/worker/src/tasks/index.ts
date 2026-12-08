import type { JobHelpers, TaskList } from 'graphile-worker';
import {
  controlarTurno,
  devolverTurno,
  enviarConvite,
  enviarMensagem,
  executarAgendador,
  executarManutencao,
  finalizarTurno,
  pegarTurnPendente,
  processarEvento,
  renovarLease,
  PRAZO_TURNO_MS,
  type Db,
  type EmailSaida,
  type Relogio,
  type TurnoEmCurso,
} from '@thrust/domain';
import { rodarAgente, type Modelo, type ServicosDeEntrada } from '@thrust/agent';
import type { Canal } from '@thrust/channel';

export type Dependencias = {
  db: Db;
  relogio: Relogio;
  canal: Canal;
  modelo: Modelo;
  /** URL assinada do arquivo no storage, para a Meta baixar a mídia do produto. */
  urlDaMidia?: (storageKey: string) => Promise<string>;
  /** Leitura de mídia e Moderation, antes do agente. */
  entrada?: ServicosDeEntrada;
  /** Envio dos convites do painel. */
  email?: EmailSaida;
  /** Endereço do painel, para o link do convite. */
  urlPainel?: string;
  workerId: string;
};

/** Renovação da lease do Turn (90 s) enquanto o turno roda. */
export const RENOVAR_LEASE_MS = 20_000;
/** O indicador de digitação dura até 25 s na Meta. */
export const RENOVAR_DIGITANDO_MS = 25_000;
/** Folga antes do prazo de 60 s, para gravar o fim do turno ainda como dono. */
export const FOLGA_PRAZO_MS = 5_000;

const id = (payload: unknown, campo: string): string => {
  const v = (payload as Record<string, unknown> | null)?.[campo];
  if (typeof v !== 'string') throw new Error(`payload sem ${campo}: ${JSON.stringify(payload)}`);
  return v;
};

/** Tasks do worker. Cada job só carrega ids; a task lê o estado atual no banco. */
export function criarTasks(deps: Dependencias): TaskList {
  return {
    async ping(payload, helpers) {
      helpers.logger.info(`ping ${JSON.stringify(payload)}`);
    },

    async processarEvento(payload) {
      const { db, relogio, canal } = deps;
      await processarEvento(db, id(payload, 'eventoId'), { relogio, lerEventos: (p) => canal.lerEventos(p) });
    },

    async rodarTurno(payload, helpers) {
      const { db, relogio, workerId } = deps;
      const pego = await pegarTurnPendente(db, { conversaId: id(payload, 'conversaId'), workerId, relogio });
      if (!pego) return; // outro turno rodando, ou o debounce ainda não venceu
      await rodarTurno(deps, { turnId: pego.id, workerId }, helpers);
    },

    async enviarMensagem(payload) {
      const { db, relogio, canal } = deps;
      await enviarMensagem(db, id(payload, 'mensagemId'), { canal, relogio, urlDaMidia: deps.urlDaMidia });
    },

    async enviarConvite(payload, helpers) {
      const { db, relogio, email, urlPainel } = deps;
      if (!email || !urlPainel) throw new Error('e-mail não configurado no worker');
      const job = helpers.job;
      const ultimaTentativa = job ? job.attempts >= job.max_attempts : false;
      // A falha passageira lança, e o Graphile tenta de novo com espera crescente.
      const { resultado } = await enviarConvite(db, id(payload, 'conviteId'), {
        email,
        urlPainel,
        relogio,
        ultimaTentativa,
      });
      if (resultado === 'falhou') helpers.logger.warn(`convite ${id(payload, 'conviteId')}: envio recusado`);
    },

    async agendador() {
      await executarAgendador(deps.db, deps.relogio);
    },

    async manutencao() {
      await executarManutencao(deps.db, deps.relogio);
    },
  };
}

async function rodarTurno(deps: Dependencias, turno: TurnoEmCurso, helpers: JobHelpers): Promise<void> {
  const { db, relogio, canal, modelo, entrada } = deps;
  const desligando = helpers.abortSignal;
  if (desligando?.aborted) return devolverTurno(db, turno, relogio);

  const decisao = await controlarTurno(db, turno, relogio);
  if (decisao.acao === 'pular') return; // o Controle encerrou o turno, e o "digitando" não sai (A3)

  const cancelar = new AbortController();
  const aoDesligar = () => cancelar.abort(desligando?.reason);
  desligando?.addEventListener('abort', aoDesligar);
  const prazo = setTimeout(() => cancelar.abort(new Error('prazo do turno')), PRAZO_TURNO_MS - FOLGA_PRAZO_MS);
  const lease = setInterval(() => {
    renovarLease(db, turno, relogio).catch((e) => helpers.logger.error(`renovar lease: ${String(e)}`));
  }, RENOVAR_LEASE_MS);
  const alvo = decisao.ultimaMensagemLead;
  const digitar = () => {
    if (alvo) canal.digitando(alvo).catch((e) => helpers.logger.warn(`indicador de digitação: ${String(e)}`));
  };
  digitar();
  const digitando = setInterval(digitar, RENOVAR_DIGITANDO_MS);

  try {
    const fim = await rodarAgente({ db, modelo, relogio, entrada }, turno, { signal: cancelar.signal });
    if (fim.status === 'perdido') helpers.logger.warn(`turno ${turno.turnId} perdido para outro worker`);
  } catch (erro) {
    if (desligando?.aborted) {
      // Parada no deploy: o turno volta para pendente em vez de esperar a lease vencer.
      await devolverTurno(db, turno, relogio);
      return;
    }
    // Prazo do turno estourado: o DOMAIN grava o falhou e envia o fallback ao lead.
    await finalizarTurno(db, turno, { status: 'falhou', lastError: `prazo do turno: ${String(erro)}` }, relogio);
  } finally {
    clearTimeout(prazo);
    clearInterval(lease);
    clearInterval(digitando);
    desligando?.removeEventListener('abort', aoDesligar);
  }
}

/** Agendador e manutenção a cada minuto: os dois calculam tudo a partir do estado, sem backfill. */
export const CRONTAB = ['* * * * * agendador', '* * * * * manutencao'].join('\n');
