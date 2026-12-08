// Manutenção (crontab, a cada minuto): aplica as leases vencidas de Turns e Mensagens, reconcilia
// as mensagens incertas e reenfileira o que está parado há mais de 2 minutos sem job. O tempo de recuperação de uma
// queda vem daqui, e não do Graphile, que só libera os jobs de um worker morto em até 4 horas.
import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import { existeJob, travarConversa } from '../fila/index.ts';
import { enfileirarTurno, jobKeyTurno } from '../entrada/index.ts';
import { enfileirarEnvio, reconciliarIncertas } from '../saida/index.ts';
import { aplicarFallback } from './fallback.ts';
import { voltarParaFila } from './fim.ts';

/** Vezes que um Turn com lease vencida volta para a fila antes de terminar falhou. */
export const DEVOLUCOES_MAXIMAS = 2;
/** Tempo sem job a partir do qual a manutenção reenfileira um pendente. */
export const PARADO_MS = 120_000;

export async function executarManutencao(db: Db, relogio: Relogio): Promise<void> {
  const agora = relogio.agora();
  const cliente = db.cliente(CTX_SISTEMA);

  // Turns rodando com a lease vencida.
  const vencidos = await cliente.turns.findMany({
    where: { status: 'rodando', lockedUntil: { lt: agora } },
    select: { id: true, conversaId: true },
  });
  for (const v of vencidos) {
    await cliente.$transaction(async (tx) => {
      await travarConversa(tx, v.conversaId);
      const turn = await tx.turns.findUnique({ where: { id: v.id } });
      if (!turn || turn.status !== 'rodando' || !turn.lockedUntil || turn.lockedUntil >= agora) return;
      const respondeu = await tx.mensagens.count({ where: { turnId: turn.id, direcao: 'saida' } });
      if (respondeu > 0 || turn.attempts > DEVOLUCOES_MAXIMAS) {
        // Rodar de novo com resposta gravada duplicaria a resposta. Sem resposta, o lead recebe o fallback.
        await tx.turns.update({
          where: { id: turn.id },
          data: {
            status: 'falhou',
            lockedUntil: null,
            lastError:
              respondeu > 0 ? 'lease vencida depois de gravar a resposta' : 'lease vencida: tentativas esgotadas',
            updatedAt: agora,
          },
        });
        await aplicarFallback(tx, turn, agora);
        return;
      }
      await voltarParaFila(tx, turn.id, turn.conversaId, agora);
    });
  }

  // Mensagens enviando com a lease vencida: não dá para saber se a requisição saiu.
  const enviando = await cliente.mensagens.findMany({
    where: { status: 'enviando', lockedUntil: { lt: agora } },
    select: { id: true, conversaId: true },
  });
  for (const m of enviando) {
    await cliente.$transaction(async (tx) => {
      await travarConversa(tx, m.conversaId);
      const { count } = await tx.mensagens.updateMany({
        where: { id: m.id, status: 'enviando', lockedUntil: { lt: agora } },
        data: { status: 'incerta', lockedUntil: null, dataIncerta: agora, updatedAt: agora },
      });
      if (count === 0) return;
      // A incerta não segura as seguintes, e a reconciliação decide depois se ela é reenviada.
      const proxima = await tx.mensagens.findFirst({
        where: { conversaId: m.conversaId, direcao: 'saida', status: 'pendente' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (proxima) await enfileirarEnvio(tx, proxima.id);
    });
  }

  // Incertas sem status há 5 minutos: reenvia, marca falhou ou espera.
  await reconciliarIncertas(db, relogio);

  // Pendentes parados há mais de 2 minutos sem job.
  const limite = new Date(agora.getTime() - PARADO_MS);
  const turnsParados = await cliente.turns.findMany({
    where: { status: 'pendente', runAt: { lt: limite } },
    select: { conversaId: true },
  });
  for (const t of turnsParados) {
    await cliente.$transaction(async (tx) => {
      if (!(await existeJob(tx, { task: 'rodarTurno', key: jobKeyTurno(t.conversaId) }))) {
        await enfileirarTurno(tx, t.conversaId, agora);
      }
    });
  }
  const mensagensParadas = await cliente.mensagens.findMany({
    where: { direcao: 'saida', status: 'pendente', createdAt: { lt: limite } },
    select: { id: true },
  });
  for (const m of mensagensParadas) {
    await cliente.$transaction(async (tx) => {
      if (!(await existeJob(tx, { task: 'enviarMensagem', payload: { mensagemId: m.id } }))) {
        await enfileirarEnvio(tx, m.id);
      }
    });
  }
}
