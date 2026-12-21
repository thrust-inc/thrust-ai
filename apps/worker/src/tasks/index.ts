import type { JobHelpers, TaskList } from 'graphile-worker';
import {
  controlarTurno,
  devolverTurno,
  enviarConvite,
  enviarEventoMeta,
  enviarMensagem,
  executarAgendador,
  executarManutencao,
  finalizarTurno,
  gravarAnuncioBuscado,
  gravarMidiaRecuperada,
  midiaABuscar,
  registrarFalhaDaBusca,
  pegarTurnPendente,
  processarEvento,
  renovarLease,
  sincronizarAnuncios,
  sincronizarTemplates,
  sourceIdDoAnuncio,
  PRAZO_TURNO_MS,
  type AnuncioDaMeta,
  type AnuncioSemVinculo,
  type EnvioEventosMeta,
  type Db,
  type EmailSaida,
  type ModelosDeAtendimento,
  type Relogio,
  type TemplateDaMeta,
  type TurnoEmCurso,
} from '@thrust/domain';
import { rodarAgente, type Modelo, type ServicosDeEntrada, type Verificador } from '@thrust/agent';
import type { Canal } from '@thrust/channel';
import { buscarMidia } from '../buscar-midia.ts';

export type Dependencias = {
  db: Db;
  relogio: Relogio;
  canal: Canal;
  modelo: Modelo;
  /** Modelos de atendimento lidos na subida. O produto que aponta para um deles é conduzido pelo motor. */
  modelos?: ModelosDeAtendimento;
  /** URL assinada do arquivo no storage, para a Meta baixar a mídia do produto. */
  urlDaMidia?: (storageKey: string) => Promise<string>;
  /** Leitura de mídia e Moderation, antes do agente. */
  entrada?: ServicosDeEntrada;
  /** Lê as respostas do lead no portão de triagem (A46). */
  verificador?: Verificador;
  /** Envio dos convites do painel. */
  email?: EmailSaida;
  /** Endereço do painel, para o link do convite. */
  urlPainel?: string;
  /** Templates da conta na Meta. Sem o canal real, a sincronização não roda. */
  templates?: { wabaId: string; listar: () => Promise<TemplateDaMeta[]> };
  /**
   * Anúncios na Meta (A41). A busca de um anúncio só precisa do token, e a lista, da conta de
   * anúncios. Sem o canal real, as duas tasks não fazem nada.
   */
  anuncios?: {
    listar?: () => Promise<AnuncioDaMeta[]>;
    buscar: (sourceId: string) => Promise<AnuncioDaMeta | null>;
  };
  /** Envio dos eventos à Conversions API (A42). Sem o canal real, nenhum evento sai. */
  eventosMeta?: EnvioEventosMeta;
  /** Liga o evento offline, que leva o telefone do lead em hash (A44). */
  eventosOffline?: boolean;
  /** Chave geral (A51): o agente não responde, e a conversa em que o lead escreve passa para a equipe. */
  agentePausado?: boolean;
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

    async enviarEventoMeta(payload, helpers) {
      const { db, relogio, eventosMeta } = deps;
      const job = helpers.job;
      const ultimaTentativa = job ? job.attempts >= job.max_attempts : false;
      // A falha passageira lança, e o Graphile tenta de novo com espera crescente.
      const { resultado } = await enviarEventoMeta(db, id(payload, 'eventoId'), {
        meta: eventosMeta ?? null,
        offline: deps.eventosOffline ?? false,
        relogio,
        ultimaTentativa,
      });
      if (resultado === 'erro') helpers.logger.warn(`evento ${id(payload, 'eventoId')}: a Meta não aceitou`);
    },

    async buscarMidia(payload, helpers) {
      const { db, relogio, canal, entrada } = deps;
      const midiaId = id(payload, 'midiaId');
      const job = helpers.job;
      const ultimaTentativa = job ? job.attempts >= job.max_attempts : true;
      const resultado = await buscarMidia(
        {
          obter: (m) => midiaABuscar(db, m),
          baixar: (alvo) => canal.baixarMidia(alvo),
          armazenamento: entrada?.armazenamento ?? null,
          registrar: (p) => gravarMidiaRecuperada(db, p, relogio),
          registrarFalha: (m) => registrarFalhaDaBusca(db, m, relogio),
        },
        midiaId,
        { ultimaTentativa },
      );
      if (resultado === 'falhou') helpers.logger.warn(`mídia ${midiaId}: a busca na Meta não trouxe o arquivo`);
    },

    async agendador() {
      await executarAgendador(deps.db, deps.relogio, { agentePausado: deps.agentePausado });
    },

    async manutencao() {
      await executarManutencao(deps.db, deps.relogio);
    },

    async sincronizarTemplates() {
      const { db, relogio, templates } = deps;
      if (!templates) return;
      // A lista vem inteira ou a chamada falha: com erro na Meta, a tabela fica como estava.
      await sincronizarTemplates(db, templates.wabaId, await templates.listar(), relogio);
    },

    async sincronizarAnuncios(_payload, helpers) {
      const { db, relogio, anuncios } = deps;
      if (!anuncios?.listar) return;
      // A lista vem inteira ou a chamada falha: com erro na Meta, a tabela fica como estava.
      const { semVinculo } = await sincronizarAnuncios(db, await anuncios.listar(), relogio);
      for (const a of semVinculo) avisarSemVinculo(helpers, a);
    },

    async buscarAnuncio(payload, helpers) {
      const { db, relogio, anuncios } = deps;
      if (!anuncios) return;
      const anuncioId = id(payload, 'anuncioId');
      const sourceId = await sourceIdDoAnuncio(db, anuncioId);
      if (!sourceId) return;
      // A falha da Meta lança, e o Graphile tenta de novo. O turno do lead não depende deste job.
      const { semVinculo } = await gravarAnuncioBuscado(db, anuncioId, await anuncios.buscar(sourceId), relogio);
      if (semVinculo) avisarSemVinculo(helpers, semVinculo);
    },
  };
}

/** Anúncio sem produto fica no registro até alguém ligar: a tela de correção é da etapa 6. */
function avisarSemVinculo(helpers: JobHelpers, a: AnuncioSemVinculo): void {
  helpers.logger.warn(
    `anúncio ${a.sourceId} sem produto: campanha ${JSON.stringify(a.campanha)}, anúncio ${JSON.stringify(a.nome)}`,
  );
}

async function rodarTurno(deps: Dependencias, turno: TurnoEmCurso, helpers: JobHelpers): Promise<void> {
  const { db, relogio, canal, modelo, modelos, entrada, verificador } = deps;
  const desligando = helpers.abortSignal;
  if (desligando?.aborted) return devolverTurno(db, turno, relogio);

  const decisao = await controlarTurno(db, turno, relogio, { agentePausado: deps.agentePausado });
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
  let digitando: NodeJS.Timeout | undefined;
  const aoAtender = () => {
    if (digitando) return;
    digitar();
    digitando = setInterval(digitar, RENOVAR_DIGITANDO_MS);
  };
  // No portão de triagem, o turno pode terminar em silêncio: o indicador espera a decisão (A46).
  if (!decisao.noPortao) aoAtender();

  try {
    const avisar = (aviso: string) => helpers.logger.warn(aviso);
    const fim = await rodarAgente({ db, modelo, modelos, relogio, entrada, verificador, avisar }, turno, {
      signal: cancelar.signal,
      aoAtender,
    });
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

/**
 * Agendador e manutenção a cada minuto: os dois calculam tudo a partir do estado, sem backfill.
 * Os templates acompanham a Meta a cada 5 minutos; a tentativa que falha não repete, a seguinte resolve.
 * A chave faz a execução nova tomar o lugar da que falhou, sem acumular job morto na fila.
 */
export const CRONTAB = [
  '* * * * * agendador',
  '* * * * * manutencao',
  '*/5 * * * * sincronizarTemplates ?max=1&jobKey=sincronizarTemplates&jobKeyMode=replace',
  '*/15 * * * * sincronizarAnuncios ?max=1&jobKey=sincronizarAnuncios&jobKeyMode=replace',
].join('\n');
