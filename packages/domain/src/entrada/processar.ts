// ENTRADA (task processarEvento): lê o evento recebido, resolve lead e conversa, grava a mensagem
// e cria ou adia o Turn. Os jobs podem rodar fora de ordem: a ordem vale pelo timestamp do WhatsApp.
import { CTX_SISTEMA, type Db, type Relogio, type Transacao } from '../base/index.ts';
import { travarConversa } from '../fila/index.ts';
import { limparDadosSensiveis } from '../limpeza/index.ts';
import type { EventoCanal, EventoMensagem } from '../canal/index.ts';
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
    }
    await tx.eventosEntrada.update({ where: { id: eventoId }, data: { dataProcessamento: agora, updatedAt: agora } });
  });
}

async function gravarMensagemDoLead(tx: Transacao, e: EventoMensagem, relogio: Relogio): Promise<void> {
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
  const { dataUltimaEntrada } = await tx.conversas.findUniqueOrThrow({
    where: { id: conversa.id },
    select: { dataUltimaEntrada: true },
  });

  // Dedupe: a Meta reenvia o mesmo evento, inclusive na volta de uma queda.
  if (await tx.mensagens.findUnique({ where: { waMessageId: e.waMessageId }, select: { id: true } })) return;

  if (e.referral) {
    await atribuirAnuncio(tx, { conversaId: conversa.id, referral: e.referral, dataReferral: e.dataWhatsapp, agora });
  }
  const turn = await criarOuAdiarTurn(tx, conversa.id, agora);
  await tx.mensagens.create({
    data: {
      conversaId: conversa.id,
      turnId: turn.id,
      direcao: 'entrada',
      origem: 'lead',
      texto: limparDadosSensiveis(e.texto),
      waMessageId: e.waMessageId,
      dataWhatsapp: e.dataWhatsapp,
      createdAt: agora,
      updatedAt: agora,
    },
  });
  // A janela de 24 h conta da mensagem mais recente do lead; um job atrasado não a faz voltar.
  if (!dataUltimaEntrada || e.dataWhatsapp > dataUltimaEntrada) {
    await tx.conversas.update({
      where: { id: conversa.id },
      data: { dataUltimaEntrada: e.dataWhatsapp, updatedAt: agora },
    });
  }
}
