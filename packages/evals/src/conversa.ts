// Executa um caso no agente real: importa o produto, cria o anúncio dele e, para cada mensagem do
// lead, passa pelo mesmo caminho da produção (ENTRADA, Controle, agente e SAÍDA pelo simulador).
// O relógio é fixo e avança à mão: o debounce vence sem esperar, e o caso é reproduzível.
import { readFileSync } from 'node:fs';
import {
  controlarTurno,
  enviarMensagem,
  importarProduto,
  lerArquivoProduto,
  pegarTurnPendente,
  processarEvento,
  registrarEventoEntrada,
  CTX_SISTEMA,
  DEBOUNCE_MS,
  type Db,
  type Relogio,
} from '@thrust/domain';
import { rodarAgente, type Modelo } from '@thrust/agent';
import { payloadSimulador, PHONE_NUMBER_ID_SIMULADOR, type Canal } from '@thrust/channel';
import type { Caso, ConversaExecutada, EstadoFinal, Passo } from './tipos.ts';

const CATALOGO = new URL('../../domain/catalogo/', import.meta.url);
const TELEFONE_LEAD = '5511900000000';
const SOURCE_ID = 'evals-anuncio';
const WORKER_ID = 'evals';
/** Intervalo entre as mensagens do lead. */
const INTERVALO_MS = 60_000;

export type DependenciasConversa = {
  db: Db;
  modelo: Modelo;
  canal: Canal;
  relogio: Relogio & { avancar(ms: number): void };
};

export async function executarConversa(
  deps: DependenciasConversa,
  produto: string,
  caso: Pick<Caso, 'mensagens' | 'ajustarCarga'>,
): Promise<ConversaExecutada> {
  const { db, modelo, canal, relogio } = deps;
  const cliente = db.cliente(CTX_SISTEMA);

  const carga = lerArquivoProduto(JSON.parse(readFileSync(new URL(`${produto}.json`, CATALOGO), 'utf8')));
  caso.ajustarCarga?.(carga, produto);
  const { produtoId } = await importarProduto(db, carga, relogio);
  await cliente.waAccounts.create({ data: { wabaId: 'evals', phoneNumberId: PHONE_NUMBER_ID_SIMULADOR } });
  // Anúncio do produto sem persona: vale a persona padrão (A20).
  await cliente.anunciosMeta.create({ data: { sourceId: SOURCE_ID, produtoId } });

  const passos: Passo[] = [];
  const vistas = new Set<string>();
  const tokens = { entrada: 0, saida: 0, cacheLido: 0, cacheGravado: 0, entradaJuiz: 0, saidaJuiz: 0 };

  for (const [i, texto] of caso.mensagens.entries()) {
    if (i > 0) relogio.avancar(INTERVALO_MS);
    const payload = payloadSimulador({
      telefone: TELEFONE_LEAD,
      nome: 'Lead',
      texto,
      data: relogio.agora(),
      ...(i === 0 ? { referral: { sourceId: SOURCE_ID } } : {}),
    });
    const { id } = await registrarEventoEntrada(db, payload, relogio);
    await processarEvento(db, id, { relogio, lerEventos: (p) => canal.lerEventos(p) });
    relogio.avancar(DEBOUNCE_MS + 1_000);

    const conversa = await cliente.conversas.findFirstOrThrow({ select: { id: true } });
    const pego = await pegarTurnPendente(db, { conversaId: conversa.id, workerId: WORKER_ID, relogio });
    if (!pego) throw new Error(`nenhum turno pendente depois da mensagem ${i + 1}`);
    const turno = { turnId: pego.id, workerId: WORKER_ID };

    const decisao = await controlarTurno(db, turno, relogio);
    const status =
      decisao.acao === 'pular'
        ? `pulado pelo Controle (${decisao.motivo})`
        : (await rodarAgente({ db, modelo, relogio }, turno)).status;

    // SAÍDA: envia as pendentes pelo simulador, na ordem, como faria o job enviarMensagem.
    const pendentes = await cliente.mensagens.findMany({
      where: { conversaId: conversa.id, direcao: 'saida', status: 'pendente' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    for (const m of pendentes) await enviarMensagem(db, m.id, { canal, relogio });

    const saidas = await cliente.mensagens.findMany({
      where: { conversaId: conversa.id, direcao: 'saida' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, texto: true, origem: true },
    });
    const novas = saidas.filter((m) => !vistas.has(m.id));
    novas.forEach((m) => vistas.add(m.id));

    const turn = await cliente.turns.findUniqueOrThrow({ where: { id: turno.turnId } });
    tokens.entrada += turn.tokensEntrada ?? 0;
    tokens.saida += turn.tokensSaida ?? 0;
    tokens.cacheLido += turn.tokensCacheLido ?? 0;
    tokens.cacheGravado += turn.tokensCacheGravado ?? 0;
    const tools = await cliente.toolCalls.findMany({
      where: { turnId: turno.turnId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    const foraDeResponder = await cliente.eventos.findMany({
      where: { entidade: 'Turns', entidadeId: turno.turnId, tipo: 'turno.texto_fora_de_tool' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { dados: true },
    });

    passos.push({
      lead: texto,
      ...(foraDeResponder.length
        ? { foraDeResponder: foraDeResponder.map((e) => String((e.dados as { texto?: unknown }).texto ?? '')) }
        : {}),
      agente: novas.map((m) => (m.origem === 'agente' ? (m.texto ?? '') : `[aviso automático] ${m.texto ?? ''}`)),
      tools: tools.map((t) => ({ nome: t.tool, args: t.args, resultado: t.result })),
      turno: turn.lastError ? `${status}: ${turn.lastError}` : status,
    });
  }

  return { produto, passos, estado: await lerEstadoFinal(db), tokens };
}

async function lerEstadoFinal(db: Db): Promise<EstadoFinal> {
  const cliente = db.cliente(CTX_SISTEMA);
  const conversa = await cliente.conversas.findFirstOrThrow();
  const qualificacoes = await cliente.qualificacoes.findMany({
    include: { produto: { select: { codigo: true, nome: true } } },
  });
  const visitas = await cliente.visitas.findMany({ orderBy: { dataHora: 'asc' } });
  const notificacoes = await cliente.notificacoes.findMany({ orderBy: { createdAt: 'asc' } });
  return {
    conversa: {
      status: conversa.status,
      pedidoOptOut: conversa.dataPedidoOptOut !== null,
      optOut: conversa.dataOptOut !== null,
    },
    qualificacoes: qualificacoes.map((q) => ({
      produto: q.produto.codigo ?? q.produto.nome,
      status: q.status,
      marcado: q.dataMarcacaoInteresse !== null,
    })),
    visitas: visitas.map((v) => ({ status: v.status, inicio: v.dataHora.toISOString() })),
    notificacoes: notificacoes.map((n) => n.tipo),
  };
}
