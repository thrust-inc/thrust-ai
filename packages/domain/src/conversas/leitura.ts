import { CTX_SISTEMA, type Db } from '../base/index.ts';
import { lerOpcoesEnviadas, type OpcoesEnviadas } from '../atendimento/index.ts';

export type ConversaDoLead = {
  conversaId: string;
  status: 'ativa' | 'com_humano' | 'encerrada';
  /** Há um Turn rodando na conversa. */
  digitando: boolean;
  mensagens: {
    id: string;
    direcao: 'entrada' | 'saida';
    origem: string;
    texto: string | null;
    status: string | null;
    data: Date;
    /** Os botões ou a lista que saíram com a mensagem. */
    opcoes: OpcoesEnviadas | null;
    /** A opção em que o lead tocou, quando a mensagem dele veio de um toque. */
    opcaoId: string | null;
  }[];
};

/**
 * A conversa de um lead num número, com todas as mensagens na ordem em que foram gravadas.
 * Usada pelo simulador; o CHAT da etapa 5 lê com o ctx do usuário.
 */
export async function obterConversaDoLead(
  db: Db,
  p: { phoneNumberId: string; telefone: string },
): Promise<ConversaDoLead | null> {
  const cliente = db.cliente(CTX_SISTEMA);
  const conversa = await cliente.conversas.findFirst({
    where: { lead: { telefone: p.telefone }, waAccount: { phoneNumberId: p.phoneNumberId } },
    include: {
      mensagens: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      turns: { where: { status: 'rodando' }, select: { id: true } },
    },
  });
  if (!conversa) return null;
  return {
    conversaId: conversa.id,
    status: conversa.status,
    digitando: conversa.turns.length > 0,
    mensagens: conversa.mensagens.map((m) => ({
      id: m.id,
      direcao: m.direcao,
      origem: m.origem,
      texto: m.texto,
      status: m.status,
      data: m.dataWhatsapp ?? m.createdAt,
      opcoes: lerOpcoesEnviadas(m.opcoes),
      opcaoId: m.opcaoId,
    })),
  };
}
