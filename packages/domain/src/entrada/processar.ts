// ENTRADA (task processarEvento): lê o evento recebido, resolve lead e conversa, grava a mensagem
// e cria ou adia o Turn. Também grava a reação, aplica o status de entrega e registra o erro do canal. Os jobs podem rodar fora de ordem: a ordem vale pelo timestamp do WhatsApp.
import { CTX_SISTEMA, type Db, type Relogio, type Transacao } from '../base/index.ts';
import { travarConversa } from '../fila/index.ts';
import { ERRO_SEM_CONFIRMACAO } from '../saida/index.ts';
import { limparDadosSensiveis } from '../limpeza/index.ts';
import { registrarEvento } from '../auditoria/index.ts';
import type { EventoCanal, EventoErro, EventoMensagem, EventoReacao, EventoStatus, Remetente } from '../canal/index.ts';
import { resolverLead } from './identidade.ts';
import { atribuirAnuncio } from './anuncio.ts';
import { criarOuAdiarTurn } from './debounce.ts';

export type OpcoesProcessar = {
  relogio: Relogio;
  /** Adaptador do canal: transforma o payload bruto em eventos normalizados. */
  lerEventos: (payload: unknown) => EventoCanal[];
};

export async function processarEvento(db: Db, eventoId: string, opcoes: OpcoesProcessar): Promise<void> {
  const agora = opcoes.relogio.agora();
  await db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    const evento = await tx.eventosEntrada.findUnique({ where: { id: eventoId } });
    if (!evento) throw new Error(`EventosEntrada ${eventoId} não existe`);
    if (evento.dataProcessamento) return; // job repetido
    for (const e of opcoes.lerEventos(evento.payload)) {
      if (e.tipo === 'mensagem') await gravarMensagemDoLead(tx, e, opcoes.relogio);
      else if (e.tipo === 'reacao') await gravarReacao(tx, e, opcoes.relogio);
      else if (e.tipo === 'status') await aplicarStatus(tx, e, agora);
      else await gravarErroDoCanal(tx, e, opcoes.relogio);
    }
    await tx.eventosEntrada.update({ where: { id: eventoId }, data: { dataProcessamento: agora, updatedAt: agora } });
  });
}

/** Lead e conversa do remetente, com a conversa travada até o fim da transação. */
async function abrirConversa(
  tx: Transacao,
  e: { phoneNumberId: string; de: Remetente },
  relogio: Relogio,
): Promise<{ id: string; dataUltimaEntrada: Date | null }> {
  const agora = relogio.agora();
  const wa = await tx.waAccounts.findUnique({ where: { phoneNumberId: e.phoneNumberId } });
  if (!wa) throw new Error(`número ${e.phoneNumberId} não cadastrado em WaAccounts`);

  const lead = await resolverLead(tx, e.de, relogio);
  const conversa = await tx.conversas.upsert({
    where: { leadId_waAccountId: { leadId: lead.id, waAccountId: wa.id } },
    create: { leadId: lead.id, waAccountId: wa.id, createdAt: agora, updatedAt: agora },
    update: {},
    select: { id: true },
  });
  await travarConversa(tx, conversa.id);
  return tx.conversas.findUniqueOrThrow({
    where: { id: conversa.id },
    select: { id: true, dataUltimaEntrada: true },
  });
}

const MARCADOR_MIDIA = {
  audio: '[o lead enviou um áudio]',
  imagem: '[o lead enviou uma imagem]',
  video: '[o lead enviou um vídeo]',
  documento: '[o lead enviou um documento]',
  figurinha: '[o lead enviou uma figurinha]',
} as const;

const MARCADOR_SEM_LEITURA = {
  contato: '[o lead enviou um contato]',
  desconhecido: '[o lead enviou uma mensagem de um tipo que não dá para ler por aqui]',
} as const;

/**
 * O que o agente lê da mensagem: o texto, ou um marcador do que chegou, seguido da legenda (A9).
 * A transcrição do áudio e a descrição da imagem substituem o marcador quando a mídia é lida.
 */
export function textoParaOAgente(e: Pick<EventoMensagem, 'texto' | 'midia' | 'semLeitura'>): string {
  const marcador = e.midia ? MARCADOR_MIDIA[e.midia.tipo] : e.semLeitura ? MARCADOR_SEM_LEITURA[e.semLeitura] : null;
  return [marcador, e.texto].filter(Boolean).join(' ');
}

async function gravarMensagemDoLead(tx: Transacao, e: EventoMensagem, relogio: Relogio): Promise<void> {
  const agora = relogio.agora();
  const conversa = await abrirConversa(tx, e, relogio);
  const { dataUltimaEntrada } = conversa;

  // Dedupe: a Meta reenvia o mesmo evento, inclusive na volta de uma queda.
  if (await tx.mensagens.findUnique({ where: { waMessageId: e.waMessageId }, select: { id: true } })) return;

  if (e.referral) {
    await atribuirAnuncio(tx, { conversaId: conversa.id, referral: e.referral, dataReferral: e.dataWhatsapp, agora });
  }
  const turn = await criarOuAdiarTurn(tx, conversa.id, agora);
  const mensagem = await tx.mensagens.create({
    data: {
      conversaId: conversa.id,
      turnId: turn.id,
      direcao: 'entrada',
      origem: 'lead',
      texto: limparDadosSensiveis(textoParaOAgente(e)),
      waMessageId: e.waMessageId,
      dataWhatsapp: e.dataWhatsapp,
      createdAt: agora,
      updatedAt: agora,
    },
    select: { id: true },
  });
  if (e.midia) {
    await tx.midias.create({
      data: {
        direcao: 'recebida',
        mensagemId: mensagem.id,
        tipo: e.midia.tipo,
        mime: e.midia.mime,
        waMediaId: e.midia.waMediaId,
        createdAt: agora,
        updatedAt: agora,
      },
    });
  }
  // A janela de 24 h conta da mensagem mais recente do lead; um job atrasado não a faz voltar.
  if (!dataUltimaEntrada || e.dataWhatsapp > dataUltimaEntrada) {
    await tx.conversas.update({
      where: { id: conversa.id },
      data: { dataUltimaEntrada: e.dataWhatsapp, updatedAt: agora },
    });
  }
}

/** Reação: fica no histórico, sem Turn e sem renovar a janela de 24 h (A9). A removida não grava. */
async function gravarReacao(tx: Transacao, e: EventoReacao, relogio: Relogio): Promise<void> {
  if (!e.emoji) return;
  const agora = relogio.agora();
  const conversa = await abrirConversa(tx, e, relogio);
  if (await tx.mensagens.findUnique({ where: { waMessageId: e.waMessageId }, select: { id: true } })) return;
  await tx.mensagens.create({
    data: {
      conversaId: conversa.id,
      direcao: 'entrada',
      origem: 'lead',
      texto: `[o lead reagiu com ${e.emoji}]`,
      waMessageId: e.waMessageId,
      dataWhatsapp: e.dataWhatsapp,
      createdAt: agora,
      updatedAt: agora,
    },
  });
}

const ORDEM_ENTREGA = { enviada: 1, entregue: 2, lida: 3, falhou: 4 } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Status de entrega: avança e não regride, porque a Meta não garante a ordem. O falhou sempre
 * grava e é final. A mensagem é achada pelo waMessageId ou, se o status chegou antes da resposta
 * do envio, pelo id da linha, que volta em biz_opaque_callback_data. Status de mensagem que não
 * é nossa é ignorado.
 */
async function aplicarStatus(tx: Transacao, e: EventoStatus, agora: Date): Promise<void> {
  const campos = { id: true, conversaId: true } as const;
  const achada =
    (await tx.mensagens.findUnique({ where: { waMessageId: e.waMessageId }, select: campos })) ??
    (e.mensagemId && UUID.test(e.mensagemId)
      ? await tx.mensagens.findFirst({
          where: { id: e.mensagemId, direcao: 'saida', waMessageId: null },
          select: campos,
        })
      : null);
  if (!achada) return;
  await travarConversa(tx, achada.conversaId);
  const m = await tx.mensagens.findUniqueOrThrow({
    where: { id: achada.id },
    select: { status: true, statusEntrega: true, waMessageId: true, codigoErro: true },
  });
  const avanca = !m.statusEntrega || ORDEM_ENTREGA[e.status] > ORDEM_ENTREGA[m.statusEntrega];
  // O status prova que a Meta aceitou a mensagem: a incerta saiu, e também a que a reconciliação
  // já tinha devolvido para pendente ou dado como falhou. Nenhuma delas é reenviada.
  const semResposta =
    m.status === 'incerta' ||
    (!m.waMessageId && (m.status === 'pendente' || (m.status === 'falhou' && m.codigoErro === ERRO_SEM_CONFIRMACAO)));
  if (!avanca && !semResposta && m.waMessageId) return;
  await tx.mensagens.update({
    where: { id: achada.id },
    data: {
      ...(m.waMessageId ? {} : { waMessageId: e.waMessageId }),
      ...(semResposta
        ? {
            status: e.status === 'falhou' ? 'falhou' : 'enviada',
            dataIncerta: null,
            proximaTentativaEm: null,
            codigoErro: null,
          }
        : {}),
      ...(avanca ? { statusEntrega: e.status } : {}),
      ...(avanca && e.status === 'falhou' ? { codigoErro: e.codigoErro } : {}),
      updatedAt: agora,
    },
  });
}

/** Erro que o canal avisa fora de uma mensagem: fica em Eventos, para o alerta da etapa 5. */
async function gravarErroDoCanal(tx: Transacao, e: EventoErro, relogio: Relogio): Promise<void> {
  const wa = await tx.waAccounts.findUnique({ where: { phoneNumberId: e.phoneNumberId }, select: { id: true } });
  if (!wa) throw new Error(`número ${e.phoneNumberId} não cadastrado em WaAccounts`);
  await registrarEvento(
    tx,
    {
      tipo: 'erro_canal',
      entidade: 'WaAccounts',
      entidadeId: wa.id,
      ator: 'sistema',
      dados: { codigo: e.codigo, detalhe: e.detalhe },
    },
    relogio,
  );
}
