// Executa um caso no agente real: importa o produto, cria o anúncio dele e, para cada mensagem do
// lead, passa pelo mesmo caminho da produção (ENTRADA, Controle, agente e SAÍDA pelo simulador).
// O relógio é fixo e avança à mão: o debounce vence sem esperar, e o caso é reproduzível.
import { readFileSync } from 'node:fs';
import {
  controlarTurno,
  enviarMensagem,
  importarProduto,
  lerArquivoProduto,
  lerModelosDeAtendimento,
  pastaDosModelos,
  pegarTurnPendente,
  processarEvento,
  registrarEventoEntrada,
  CTX_SISTEMA,
  DEBOUNCE_MS,
  type Db,
  type Relogio,
} from '@thrust/domain';
import { rodarAgente, type Modelo, type Verificador } from '@thrust/agent';
import { payloadSimulador, PHONE_NUMBER_ID_SIMULADOR, type Canal } from '@thrust/channel';
import type { Caso, ChamadaRoteiro, ConversaExecutada, EstadoFinal, Passo } from './tipos.ts';

const CATALOGO = new URL('../../domain/catalogo/', import.meta.url);
/** Os modelos de atendimento do repositório, como o worker os lê na subida. */
const MODELOS = lerModelosDeAtendimento(pastaDosModelos());
const TELEFONE_LEAD = '5511900000000';
const SOURCE_ID = 'evals-anuncio';
/** O texto que os anúncios deixam pronto para o lead enviar. */
export const MENSAGEM_PRONTA = 'Olá! Posso ter mais informações sobre isso?';
const WORKER_ID = 'evals';
/** Intervalo entre as mensagens do lead. */
const INTERVALO_MS = 60_000;

export type DependenciasConversa = {
  db: Db;
  modelo: Modelo;
  /** Só para os casos com o portão de triagem ligado. */
  verificador?: Verificador;
  canal: Canal;
  relogio: Relogio & { avancar(ms: number): void };
};

export async function executarConversa(
  deps: DependenciasConversa,
  produto: string,
  caso: Pick<Caso, 'mensagens' | 'portao' | 'ajustarCarga' | 'antes' | 'persona' | 'tambem'>,
): Promise<ConversaExecutada> {
  const { db, modelo, verificador, canal, relogio } = deps;
  const cliente = db.cliente(CTX_SISTEMA);

  const importar = async (arquivo: string) => {
    const carga = lerArquivoProduto(JSON.parse(readFileSync(new URL(`${arquivo}.json`, CATALOGO), 'utf8')));
    caso.ajustarCarga?.(carga, arquivo);
    return importarProduto(db, carga, relogio);
  };
  const { produtoId } = await importar(produto);
  // Os outros produtos do caso só existem no banco: o lead chega pelo anúncio do primeiro (A37).
  for (const outro of caso.tambem ?? []) if (outro !== produto) await importar(outro);
  if (caso.portao) await cliente.produtos.update({ where: { id: produtoId }, data: { portao: true } });
  await cliente.waAccounts.create({ data: { wabaId: 'evals', phoneNumberId: PHONE_NUMBER_ID_SIMULADOR } });
  // Anúncio do produto. A persona do caso é a que o anúncio mirava (A20), e não a do lead (A31).
  const persona = caso.persona
    ? await cliente.perfisComprador.findFirstOrThrow({ where: { produtoId, codigo: caso.persona } })
    : null;
  await cliente.anunciosMeta.create({
    data: {
      sourceId: SOURCE_ID,
      produtoId,
      perfilCompradorId: persona?.id ?? null,
      // Como em produção: a mensagem pronta é lida do anúncio, e o portão não a manda ao verificador.
      mensagemPronta: MENSAGEM_PRONTA,
    },
  });

  const antes: Passo[] = [];
  const passos: Passo[] = [];
  const vistas = new Set<string>();
  const tokens = { entrada: 0, saida: 0, cacheLido: 0, cacheGravado: 0, entradaJuiz: 0, saidaJuiz: 0 };

  // Primeiro os turnos do estado inicial, com o modelo roteirizado; depois os do caso, com o agente.
  const turnos = [
    ...(caso.antes ?? []).map((t) => ({ texto: t.lead, modelo: modeloDoRoteiro(t.chamadas), destino: antes })),
    ...caso.mensagens.map((texto) => ({ texto, modelo, destino: passos })),
  ];
  for (const [i, { texto, modelo, destino }] of turnos.entries()) {
    if (i > 0) relogio.avancar(INTERVALO_MS);
    const payload = payloadSimulador({
      telefone: TELEFONE_LEAD,
      nome: null,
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
        : (await rodarAgente({ db, modelo, modelos: MODELOS, verificador, relogio }, turno)).status;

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

    if (destino === antes) {
      const falha = tools.find((t) => (t.result as { ok?: unknown } | null)?.ok !== true);
      if (falha || status !== 'ok') {
        throw new Error(
          `estado inicial: o turno "${texto}" não saiu como o roteiro (${status}` +
            (falha ? `, ${falha.tool}: ${JSON.stringify(falha.result)}` : '') +
            ')',
        );
      }
    }
    destino.push({
      lead: texto,
      ...(foraDeResponder.length
        ? { foraDeResponder: foraDeResponder.map((e) => String((e.dados as { texto?: unknown }).texto ?? '')) }
        : {}),
      agente: novas.map((m) => (m.origem === 'agente' ? (m.texto ?? '') : `[aviso automático] ${m.texto ?? ''}`)),
      tools: tools.map((t) => ({ nome: t.tool, args: t.args, resultado: t.result })),
      turno: turn.lastError ? `${status}: ${turn.lastError}` : status,
    });
  }

  return { produto, antes, passos, estado: await lerEstadoFinal(db), tokens };
}

/** Modelo de um turno roteirizado: uma chamada por ida ao modelo, na ordem, e depois nada. */
function modeloDoRoteiro(chamadas: ChamadaRoteiro[]): Modelo {
  const fila = [...chamadas];
  let n = 0;
  return {
    nome: 'roteiro',
    async gerar(pedido) {
      const uso = { tokensEntrada: 0, tokensSaida: 0, tokensCacheLido: 0, tokensCacheGravado: 0 };
      const proxima = fila.shift();
      if (!proxima) return { texto: '', chamadas: [], uso };
      const ultimo = pedido.entrada.findLast((item) => item.tipo === 'resultado');
      const anterior: unknown = ultimo?.tipo === 'resultado' ? JSON.parse(ultimo.saida) : null;
      const argumentos = typeof proxima.argumentos === 'function' ? proxima.argumentos(anterior) : proxima.argumentos;
      return {
        texto: '',
        chamadas: [{ callId: `roteiro_${++n}`, nome: proxima.nome, argumentos: JSON.stringify(argumentos) }],
        uso,
      };
    },
  };
}

async function lerEstadoFinal(db: Db): Promise<EstadoFinal> {
  const cliente = db.cliente(CTX_SISTEMA);
  const conversa = await cliente.conversas.findFirstOrThrow();
  const qualificacoes = await cliente.qualificacoes.findMany({
    include: { produto: { select: { codigo: true, nome: true } } },
  });
  const visitas = await cliente.visitas.findMany({ orderBy: { dataHora: 'asc' } });
  const notificacoes = await cliente.notificacoes.findMany({ orderBy: { createdAt: 'asc' } });
  const respostas = await cliente.respostasObjetivo.findMany({ where: { conversaId: conversa.id } });
  return {
    conversa: {
      status: conversa.status,
      pedidoOptOut: conversa.dataPedidoOptOut !== null,
      conversaReal: conversa.conversaReal,
      optOut: conversa.dataOptOut !== null,
    },
    qualificacoes: qualificacoes.map((q) => ({
      produto: q.produto.codigo ?? q.produto.nome,
      status: q.status,
      marcado: q.dataMarcacaoInteresse !== null,
    })),
    visitas: visitas.map((v) => ({ status: v.status, inicio: v.dataHora.toISOString() })),
    notificacoes: notificacoes.map((n) => n.tipo),
    respostas: Object.fromEntries(respostas.map((r) => [r.chave, r.valor])),
    passagens: notificacoes.flatMap((n) => {
      const motivo = n.tipo === 'handoff' ? (n.payload as { motivo?: unknown } | null)?.motivo : null;
      return typeof motivo === 'string' ? [motivo] : [];
    }),
  };
}
