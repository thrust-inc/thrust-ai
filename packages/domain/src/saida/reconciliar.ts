// Reconciliação da mensagem incerta (spec, "Regra de reenvio"). A API do WhatsApp não tem chave de
// idempotência: reenviar o que já saiu duplica a mensagem. O status com o id da linha, tratado na
// ENTRADA, prova que ela saiu. Aqui fica o outro lado: sem status em 5 minutos, a Meta quase
// certamente não aceitou o envio.
import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import { travarConversa } from '../fila/index.ts';
import { TENTATIVAS_MAXIMAS } from './enviar.ts';
import { enfileirarEnvio } from './fila.ts';

/** Tempo sem status a partir do qual a mensagem incerta é dada como não aceita pela Meta. */
export const PRAZO_RECONCILIACAO_MS = 5 * 60_000;
/** Código da incerta que não foi reenviada: outra mensagem saiu depois, ou os reenvios acabaram. */
export const ERRO_SEM_CONFIRMACAO = 'sem_confirmacao';

/**
 * Roda na manutenção. Para cada incerta com o prazo vencido:
 * - se o caminho dos status não está comprovadamente vivo, ela espera (o custo é atraso, não duplicação);
 * - se ainda é a última mensagem de saída da conversa, volta para pendente e é reenviada;
 * - se outra já saiu depois, vira falhou: o conteúdo antigo chegaria fora de ordem.
 */
export async function reconciliarIncertas(db: Db, relogio: Relogio): Promise<void> {
  const agora = relogio.agora();
  const cliente = db.cliente(CTX_SISTEMA);
  const vencidas = await cliente.mensagens.findMany({
    where: { status: 'incerta', dataIncerta: { lte: new Date(agora.getTime() - PRAZO_RECONCILIACAO_MS) } },
    orderBy: [{ dataIncerta: 'asc' }, { id: 'asc' }],
    select: { id: true, conversaId: true },
  });
  if (vencidas.length === 0) return;
  // Um evento recebido e ainda sem processar pode ser o status que falta.
  if ((await cliente.eventosEntrada.count({ where: { dataProcessamento: null } })) > 0) return;

  for (const v of vencidas) {
    await cliente.$transaction(async (tx) => {
      await travarConversa(tx, v.conversaId);
      const m = await tx.mensagens.findUnique({ where: { id: v.id } });
      if (!m || m.status !== 'incerta' || !m.dataIncerta) return; // o status chegou nesse meio-tempo
      // O webhook recebeu algum evento, de qualquer conversa, depois do prazo desta mensagem.
      const prazo = new Date(m.dataIncerta.getTime() + PRAZO_RECONCILIACAO_MS);
      const vivo = await tx.eventosEntrada.findFirst({
        where: { dataRecebimento: { gt: prazo } },
        select: { id: true },
      });
      if (!vivo) return;

      const depois = await tx.mensagens.findFirst({
        where: {
          conversaId: m.conversaId,
          direcao: 'saida',
          interna: false,
          OR: [{ createdAt: { gt: m.createdAt } }, { createdAt: m.createdAt, id: { gt: m.id } }],
        },
        select: { id: true },
      });
      if (depois || m.tentativas + 1 >= TENTATIVAS_MAXIMAS) {
        await tx.mensagens.update({
          where: { id: m.id },
          data: { status: 'falhou', codigoErro: ERRO_SEM_CONFIRMACAO, dataIncerta: null, updatedAt: agora },
        });
        return;
      }
      await tx.mensagens.update({
        where: { id: m.id },
        data: { status: 'pendente', dataIncerta: null, tentativas: m.tentativas + 1, updatedAt: agora },
      });
      await enfileirarEnvio(tx, m.id);
    });
  }
}
