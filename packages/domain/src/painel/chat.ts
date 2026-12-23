// CHAT do painel (B3): a equipe lê as conversas, assume a que quiser, responde na que está com
// ela e devolve ao agente. Toda mudança de estado é gravada em Eventos com quem fez.
import type { CtxUsuario, Db, Relogio, Transacao } from '../base/index.ts';
import { lerOpcoesEnviadas, type OpcoesEnviadas } from '../atendimento/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import { estadoDaBusca, LIMITE_TEXTO_RESPOSTA, type EstadoBuscaMidia } from '../conversas/index.ts';
import { enfileirarTurno } from '../entrada/index.ts';
import { enfileirar, travarConversa } from '../fila/index.ts';
import { enfileirarEnvio, JANELA_MS, validarEnvio } from '../saida/index.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import type { DirecaoMensagem, OrigemMensagem, StatusConversa, StatusMensagem } from '../generated/prisma/enums.ts';
import { exigirPermissao, filtroDeConversa } from './escopo.ts';
import { LEAD, LIMITE_LISTA_PAINEL, nomeDe, type LeadNaLista } from './listas.ts';

export type MensagemDoChat = {
  id: string;
  direcao: DirecaoMensagem;
  origem: OrigemMensagem;
  texto: string | null;
  status: StatusMensagem | null;
  /** Marcador interno: aparece no CHAT e não foi enviado ao lead. */
  interna: boolean;
  data: Date;
  midias: MidiaDoChat[];
  /** Os botões ou a lista que saíram com a mensagem. */
  opcoes: OpcoesEnviadas | null;
  /** A opção em que o lead tocou, quando a mensagem dele veio de um toque. */
  opcaoId: string | null;
};

/** Mídia de uma mensagem, sem o endereço do arquivo: a tela pede o arquivo pela rota da mídia. */
export type MidiaDoChat = {
  id: string;
  tipo: string;
  mime: string | null;
  /** O arquivo está guardado e pode ser aberto. Vídeo, documento e figurinha não são guardados. */
  disponivel: boolean;
  /**
   * O áudio ou a imagem do lead que o turno não guardou, porque o Controle pulou o agente: a equipe
   * pede o arquivo à Meta se quiser. Null quando não há o que buscar.
   */
  busca: EstadoBuscaMidia | null;
  /** O arquivo passou pela Moderation. A mídia recuperada depois do turno não passa. */
  moderada: boolean;
  /** Categorias que a Moderation marcou no arquivo. */
  moderacao: string[];
};

export type ConversaNaLista = {
  id: string;
  /** Se o lead escreveu nas últimas 24 horas. Só diz algo na aba Triagem. */
  triagem: EstadoTriagem;
  /** Quantos objetivos do modelo de atendimento o lead já respondeu. */
  respostas: number;
  status: StatusConversa;
  /** A marca atual de conversa real (A45), a que libera o nudge. Não é a data da primeira vez. */
  conversaReal: boolean;
  lead: LeadNaLista;
  produto: string | null;
  ultimaMensagem: Pick<MensagemDoChat, 'direcao' | 'origem' | 'texto' | 'data'> | null;
  /** Avisos de handoff desta conversa que ninguém abriu. */
  avisosNaoVistos: number;
  /** A janela de 24 h do WhatsApp está aberta: dá para mandar texto livre. */
  janelaAberta: boolean;
  /** Está com a equipe e a última mensagem é do lead. A mesma conta do indicador "Aguardando". */
  aguardandoResposta: boolean;
  ultimaAtividade: Date;
};

export type ConversaAberta = Omit<
  ConversaNaLista,
  'triagem' | 'respostas' | 'ultimaMensagem' | 'ultimaAtividade' | 'aguardandoResposta'
> & {
  /** Quando a janela de 24 h fecha (ou fechou). Sem mensagem do lead, não há janela. */
  janelaFechaEm: Date | null;
  /** Há um turno do agente rodando. */
  digitando: boolean;
  mensagens: MensagemDoChat[];
};

function janela(dataUltimaEntrada: Date | null, agora: Date) {
  const fechaEm = dataUltimaEntrada ? new Date(dataUltimaEntrada.getTime() + JANELA_MS) : null;
  return { janelaFechaEm: fechaEm, janelaAberta: !!fechaEm && agora < fechaEm };
}

/**
 * As duas partes da aba Conversas (A48), uma o contrário da outra: as conversas e o grupo Triagem. Em Conversas fica a que virou real
 * alguma vez, a que está ou já esteve com a equipe e a que tem visita, em qualquer status. O resto é
 * Triagem. O status entra além da data: uma conversa que espera a equipe não pode sumir da aba. A
 * conversa que a equipe mandou de volta para a Triagem (A49) fica nela, mesmo com as datas.
 */
export const NA_ABA = {
  conversas: {
    OR: [
      { status: 'com_humano' },
      {
        dataEnvioTriagem: null,
        OR: [{ dataConversaReal: { not: null } }, { dataPrimeiraPassagem: { not: null } }, { visitas: { some: {} } }],
      },
    ],
  },
  triagem: {
    status: { not: 'com_humano' },
    OR: [
      { dataEnvioTriagem: { not: null } },
      { dataConversaReal: null, dataPrimeiraPassagem: null, visitas: { none: {} } },
    ],
  },
} satisfies Record<string, Prisma.ConversasWhereInput>;

/** A conversa espera a equipe: o lead escreveu por último, ou ela chegou e ninguém abriu. */
const esperaEquipe = (c: ConversaNaLista) =>
  c.status === 'com_humano' && (c.aguardandoResposta || c.avisosNaoVistos > 0);

/**
 * Primeiro as que esperam a equipe, com a espera mais longa no topo; depois as outras que estão com
 * ela; e por fim o resto. Nos dois últimos grupos, a de atividade mais recente vem antes.
 */
export async function listarConversas(db: Db, ctx: CtxUsuario, relogio: Relogio): Promise<ConversaNaLista[]> {
  const where = { ...(await filtroDeConversa(db, ctx)), ...NA_ABA.conversas };
  const lista = await lerConversas(db, ctx, relogio, { where, take: LIMITE_LISTA_PAINEL });
  const grupo = (c: ConversaNaLista) => (esperaEquipe(c) ? 0 : c.status === 'com_humano' ? 1 : 2);
  return lista.sort((a, b) => {
    const recentes = b.ultimaAtividade.getTime() - a.ultimaAtividade.getTime();
    return grupo(a) - grupo(b) || (grupo(a) === 0 ? -recentes : recentes);
  });
}

/** Conversas da Triagem em cada página. */
export const CONVERSAS_POR_PAGINA = 50;

/**
 * Onde está cada conversa da Triagem: em andamento enquanto a janela de 24 horas do lead está aberta,
 * parada depois. Sai da data da última mensagem dele, para o filtro rodar no banco.
 */
export const ESTADOS_TRIAGEM = ['em_andamento', 'parada'] as const;
export type EstadoTriagem = (typeof ESTADOS_TRIAGEM)[number];

const noEstado = (agora: Date) => {
  const limite = new Date(agora.getTime() - JANELA_MS);
  return {
    em_andamento: { dataUltimaEntrada: { gt: limite } },
    parada: { OR: [{ dataUltimaEntrada: null }, { dataUltimaEntrada: { lte: limite } }] },
  } satisfies Record<EstadoTriagem, Prisma.ConversasWhereInput>;
};

/** O mesmo que noEstado, para uma conversa já lida. */
const estadoNaTriagem = (dataUltimaEntrada: Date | null, agora: Date): EstadoTriagem =>
  janela(dataUltimaEntrada, agora).janelaAberta ? 'em_andamento' : 'parada';

export type PaginaDaTriagem = {
  conversas: ConversaNaLista[];
  pagina: number;
  paginas: number;
  /** Conversas nos estados pedidos. */
  total: number;
  contagem: Record<EstadoTriagem, number>;
};

/** Quantas conversas há na Triagem, em cada estado. */
export async function contarTriagem(db: Db, ctx: CtxUsuario, relogio: Relogio): Promise<Record<EstadoTriagem, number>> {
  const naAba = { ...(await filtroDeConversa(db, ctx)), ...NA_ABA.triagem };
  const estados = noEstado(relogio.agora());
  const contar = (e: EstadoTriagem) => db.cliente(ctx).conversas.count({ where: { AND: [naAba, estados[e]] } });
  const [em_andamento, parada] = await Promise.all([contar('em_andamento'), contar('parada')]);
  return { em_andamento, parada };
}

/**
 * As conversas que ainda não viraram reais, pela última mensagem do lead, da mais recente para a mais
 * antiga. É onde fica o volume, por isso vem em páginas. Página que não existe vira a mais próxima.
 */
export async function listarTriagem(
  db: Db,
  ctx: CtxUsuario,
  relogio: Relogio,
  pagina = 1,
  /** Só as conversas nestes estados. Sem eles, a Triagem inteira. */
  estados: readonly EstadoTriagem[] = ESTADOS_TRIAGEM,
): Promise<PaginaDaTriagem> {
  const naAba = { ...(await filtroDeConversa(db, ctx)), ...NA_ABA.triagem };
  const contagem = await contarTriagem(db, ctx, relogio);
  const NO_ESTADO = noEstado(relogio.agora());
  const total = estados.reduce((soma, e) => soma + contagem[e], 0);
  const where = { AND: [naAba, { OR: estados.map((e) => NO_ESTADO[e]) }] };
  const paginas = Math.max(1, Math.ceil(total / CONVERSAS_POR_PAGINA));
  const atual = Number.isInteger(pagina) ? Math.min(Math.max(pagina, 1), paginas) : 1;
  const conversas = await lerConversas(db, ctx, relogio, {
    where,
    take: CONVERSAS_POR_PAGINA,
    skip: (atual - 1) * CONVERSAS_POR_PAGINA,
  });
  return { conversas, pagina: atual, paginas, total, contagem };
}

/** Linhas da lista, pela última mensagem do lead. Quem só reagiu não tem essa data e fica no fim. */
export async function lerConversas(
  db: Db,
  ctx: CtxUsuario,
  relogio: Relogio,
  recorte: { where: Prisma.ConversasWhereInput; take: number; skip?: number },
): Promise<ConversaNaLista[]> {
  const agora = relogio.agora();
  const conversas = await db.cliente(ctx).conversas.findMany({
    ...recorte,
    orderBy: [{ dataUltimaEntrada: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    select: {
      id: true,
      status: true,
      conversaReal: true,
      dataUltimaEntrada: true,
      createdAt: true,
      _count: { select: { respostas: true } },
      lead: LEAD,
      produtoAtivo: { select: { nome: true } },
      mensagens: {
        where: { interna: false },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 1,
        select: { direcao: true, origem: true, texto: true, createdAt: true, dataWhatsapp: true },
      },
      notificacoes: { where: { tenantId: ctx.tenantId, tipo: 'handoff', vistaEm: null }, select: { id: true } },
    },
  });
  return conversas.map((c) => {
    const ultima = c.mensagens[0];
    const dataUltima = ultima ? (ultima.dataWhatsapp ?? ultima.createdAt) : null;
    return {
      id: c.id,
      triagem: estadoNaTriagem(c.dataUltimaEntrada, agora),
      respostas: c._count.respostas,
      status: c.status,
      conversaReal: c.conversaReal,
      lead: { id: c.lead.id, nome: nomeDe(c.lead), telefone: c.lead.telefone },
      produto: c.produtoAtivo?.nome ?? null,
      ultimaMensagem: ultima
        ? { direcao: ultima.direcao, origem: ultima.origem, texto: ultima.texto, data: dataUltima as Date }
        : null,
      avisosNaoVistos: c.notificacoes.length,
      janelaAberta: janela(c.dataUltimaEntrada, agora).janelaAberta,
      aguardandoResposta: c.status === 'com_humano' && ultima?.direcao === 'entrada',
      ultimaAtividade: dataUltima ?? c.dataUltimaEntrada ?? c.createdAt,
    };
  });
}

/** A conversa com todas as mensagens. Fora do que o tenant enxerga, devolve null. */
export async function obterConversa(
  db: Db,
  ctx: CtxUsuario,
  conversaId: string,
  relogio: Relogio,
): Promise<ConversaAberta | null> {
  const c = await db.cliente(ctx).conversas.findFirst({
    where: { id: conversaId, ...(await filtroDeConversa(db, ctx)) },
    select: {
      id: true,
      status: true,
      conversaReal: true,
      dataUltimaEntrada: true,
      lead: LEAD,
      produtoAtivo: { select: { nome: true } },
      mensagens: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: { midias: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
      },
      turns: { where: { status: 'rodando' }, select: { id: true } },
      // Os avisos que abrir a conversa marca como vistos: o handoff e a indicação pendente (A37).
      notificacoes: {
        where: { tenantId: ctx.tenantId, tipo: { in: ['handoff', 'indicacao_pendente'] }, vistaEm: null },
        select: { id: true },
      },
    },
  });
  if (!c) return null;
  return {
    id: c.id,
    status: c.status,
    conversaReal: c.conversaReal,
    lead: { id: c.lead.id, nome: nomeDe(c.lead), telefone: c.lead.telefone },
    produto: c.produtoAtivo?.nome ?? null,
    avisosNaoVistos: c.notificacoes.length,
    ...janela(c.dataUltimaEntrada, relogio.agora()),
    digitando: c.turns.length > 0,
    mensagens: c.mensagens.map((m) => ({
      id: m.id,
      direcao: m.direcao,
      origem: m.origem,
      texto: m.texto,
      status: m.status,
      interna: m.interna,
      data: m.dataWhatsapp ?? m.createdAt,
      opcoes: lerOpcoesEnviadas(m.opcoes),
      opcaoId: m.opcaoId,
      midias: m.midias.map((a) => ({
        id: a.id,
        tipo: a.tipo,
        mime: a.mime,
        disponivel: a.storageKey !== null,
        busca: estadoDaBusca(a, relogio.agora()),
        moderada: a.moderadaEm !== null,
        moderacao: a.moderacao,
      })),
    })),
  };
}

/**
 * Onde está o arquivo de uma mídia da conversa, para a rota que o entrega à tela. Null quando a
 * conversa está fora do que o tenant enxerga, a mídia não é dela ou o arquivo não foi guardado.
 */
export async function arquivoDaMidia(
  db: Db,
  ctx: CtxUsuario,
  p: { conversaId: string; midiaId: string },
): Promise<{ storageKey: string; mime: string | null } | null> {
  const midia = await db.cliente(ctx).midias.findFirst({
    where: {
      id: p.midiaId,
      storageKey: { not: null },
      mensagem: { conversa: { id: p.conversaId, ...(await filtroDeConversa(db, ctx)) } },
    },
    select: { storageKey: true, mime: true },
  });
  return midia?.storageKey ? { storageKey: midia.storageKey, mime: midia.mime } : null;
}

/**
 * A equipe pede o arquivo de um áudio ou imagem do lead que o turno não guardou. O worker o baixa
 * da Meta e o guarda, e a tela o mostra na próxima leitura da conversa. Vários pedidos enquanto a
 * busca roda viram uma busca só. Com o arquivo já guardado, não há o que fazer.
 */
export async function pedirBuscaDaMidia(
  db: Db,
  ctx: CtxUsuario,
  p: { conversaId: string; midiaId: string },
  relogio: Relogio,
): Promise<{ ok: true } | ErroChat> {
  return comConversa(db, ctx, p.conversaId, async (tx, conversa) => {
    const midia = await tx.midias.findFirst({ where: { id: p.midiaId, mensagem: { conversaId: conversa.id } } });
    if (!midia) return erro('nao_encontrada');
    if (midia.storageKey) return { ok: true as const };
    const agora = relogio.agora();
    const estado = estadoDaBusca(midia, agora);
    if (estado === null) return erro('nao_encontrada');
    if (estado === 'expirada') return erro('estado_invalido');
    if (estado === 'buscando') return { ok: true as const };
    await tx.midias.update({
      where: { id: midia.id },
      data: { buscaPedidaEm: agora, buscaFalhouEm: null, updatedAt: agora },
    });
    await enfileirar(tx, 'buscarMidia', { midiaId: midia.id }, { jobKey: `buscarMidia:${midia.id}`, maxAttempts: 3 });
    await registrarEvento(
      tx,
      { tipo: 'midia_buscada', entidade: 'Midias', entidadeId: midia.id, ator: 'usuario', userId: ctx.userId },
      relogio,
    );
    return { ok: true as const };
  });
}

export type ErroChat = {
  ok: false;
  /** estado_invalido: a conversa não está no estado que a ação exige. */
  codigo: 'nao_encontrada' | 'estado_invalido' | 'janela_fechada' | 'opt_out' | 'parametro_invalido';
};

const erro = (codigo: ErroChat['codigo']): ErroChat => ({ ok: false, codigo });

/** Trava a conversa e a devolve, se o tenant a enxerga. */
async function comConversa<T>(
  db: Db,
  ctx: CtxUsuario,
  conversaId: string,
  fn: (
    tx: Transacao,
    conversa: {
      id: string;
      status: StatusConversa;
      dataUltimaEntrada: Date | null;
      dataOptOut: Date | null;
      dataPedidoOptOut: Date | null;
      dataPrimeiraPassagem: Date | null;
    },
  ) => Promise<T>,
): Promise<T | ErroChat> {
  const filtro = await filtroDeConversa(db, ctx);
  return db.cliente(ctx).$transaction(async (tx) => {
    await travarConversa(tx, conversaId);
    const conversa = await tx.conversas.findFirst({
      where: { id: conversaId, ...filtro },
      select: {
        id: true,
        status: true,
        dataUltimaEntrada: true,
        dataOptOut: true,
        dataPedidoOptOut: true,
        dataPrimeiraPassagem: true,
      },
    });
    if (!conversa) return erro('nao_encontrada');
    return fn(tx, conversa);
  });
}

async function mudarEstado(
  db: Db,
  ctx: CtxUsuario,
  conversaId: string,
  p: { de: StatusConversa; para: StatusConversa; evento: string },
  relogio: Relogio,
): Promise<{ ok: true } | ErroChat> {
  exigirPermissao(ctx, 'conversas.assumir');
  return comConversa(db, ctx, conversaId, async (tx, conversa) => {
    if (conversa.status !== p.de) return erro('estado_invalido');
    const agora = relogio.agora();
    await tx.conversas.update({
      where: { id: conversa.id },
      data: {
        status: p.para,
        // É o que mantém a conversa na aba Conversas depois que a equipe a devolve (A48).
        ...(p.para === 'com_humano' && !conversa.dataPrimeiraPassagem ? { dataPrimeiraPassagem: agora } : {}),
        // Quem a equipe assume sai da Triagem, mesmo que ela a tenha mandado para lá (A49).
        ...(p.para === 'com_humano' ? { dataEnvioTriagem: null } : {}),
        updatedAt: agora,
      },
    });
    await registrarEvento(
      tx,
      { tipo: p.evento, entidade: 'Conversas', entidadeId: conversa.id, ator: 'usuario', userId: ctx.userId },
      relogio,
    );
    return { ok: true as const };
  });
}

/**
 * A equipe intervém numa conversa que está com o agente (B3). O agente para de ser chamado: o
 * Controle pula os turnos de uma conversa com_humano.
 */
export function assumirConversa(db: Db, ctx: CtxUsuario, conversaId: string, relogio: Relogio) {
  return mudarEstado(db, ctx, conversaId, { de: 'ativa', para: 'com_humano', evento: 'conversa_assumida' }, relogio);
}

/** A conversa volta para o agente, que responde a partir da próxima mensagem do lead. */
export function devolverAoAgente(db: Db, ctx: CtxUsuario, conversaId: string, relogio: Relogio) {
  return mudarEstado(db, ctx, conversaId, { de: 'com_humano', para: 'ativa', evento: 'conversa_devolvida' }, relogio);
}

/**
 * A equipe manda de volta para a Triagem uma conversa da aba Conversas (A49). As datas que a puseram
 * lá ficam: são histórico e decidem eventos da Meta. A marca de conversa real sai, e com ela o nudge.
 * A conversa com a equipe volta para o agente. Ela volta para Conversas quando vira real de novo ou
 * passa para a equipe.
 */
export async function enviarParaTriagem(
  db: Db,
  ctx: CtxUsuario,
  conversaId: string,
  relogio: Relogio,
): Promise<{ ok: true } | ErroChat> {
  exigirPermissao(ctx, 'conversas.assumir');
  return comConversa(db, ctx, conversaId, async (tx, conversa) => {
    if (conversa.status === 'encerrada') return erro('estado_invalido');
    const emConversas = await tx.conversas.count({ where: { id: conversa.id, ...NA_ABA.conversas } });
    if (emConversas === 0) return erro('estado_invalido');
    const agora = relogio.agora();
    await tx.conversas.update({
      where: { id: conversa.id },
      data: {
        status: 'ativa',
        dataEnvioTriagem: agora,
        conversaReal: false,
        turnoConversaReal: null,
        updatedAt: agora,
      },
    });
    const ator = { entidade: 'Conversas', entidadeId: conversa.id, ator: 'usuario', userId: ctx.userId } as const;
    if (conversa.status === 'com_humano') await registrarEvento(tx, { tipo: 'conversa_devolvida', ...ator }, relogio);
    await registrarEvento(tx, { tipo: 'conversa_enviada_triagem', ...ator }, relogio);
    return { ok: true as const };
  });
}

/**
 * Resposta da equipe ao lead, numa conversa com_humano. Vale a mesma regra de envio do agente:
 * com a janela de 24 h fechada, o texto livre é bloqueado aqui, antes de gravar. A mensagem
 * sai pela SAÍDA, na fila da conversa.
 */
export async function responderComoHumano(
  db: Db,
  ctx: CtxUsuario,
  conversaId: string,
  texto: string,
  relogio: Relogio,
): Promise<{ ok: true; mensagemId: string } | ErroChat> {
  exigirPermissao(ctx, 'conversas.responder');
  const limpo = typeof texto === 'string' ? texto.trim() : '';
  if (!limpo || limpo.length > LIMITE_TEXTO_RESPOSTA) return erro('parametro_invalido');
  return comConversa(db, ctx, conversaId, async (tx, conversa) => {
    if (conversa.status !== 'com_humano') return erro('estado_invalido');
    const agora = relogio.agora();
    const validacao = validarEnvio(conversa, 'lead', agora);
    if (!validacao.ok) return erro(validacao.codigo);
    const mensagem = await tx.mensagens.create({
      data: {
        conversaId: conversa.id,
        direcao: 'saida',
        origem: 'humano',
        texto: limpo,
        status: 'pendente',
        createdAt: agora,
        updatedAt: agora,
      },
      select: { id: true },
    });
    await enfileirarEnvio(tx, mensagem.id);
    await registrarEvento(
      tx,
      {
        tipo: 'resposta_humana',
        entidade: 'Conversas',
        entidadeId: conversa.id,
        ator: 'usuario',
        userId: ctx.userId,
        dados: { mensagemId: mensagem.id },
      },
      relogio,
    );
    return { ok: true as const, mensagemId: mensagem.id };
  });
}
