// SAÍDA (task enviarMensagem): uma mensagem por vez por conversa, na ordem de criação. O job
// carrega o id de uma mensagem, mas a SAÍDA sempre pega a pendente mais antiga da conversa; ao
// concluir qualquer envio, enfileira a próxima (A1). Ela não grava direto: reporta pelo DOMAIN.
import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import type { CanalSaida, ResultadoEnvio } from '../canal/index.ts';
import { pegarMensagemPendente, travarConversa } from '../fila/index.ts';
import { iniciativaDoTrigger, validarEnvio, type Iniciativa } from './validar.ts';
import { enfileirarEnvio } from './fila.ts';

export type OpcoesEnvio = { canal: CanalSaida; relogio: Relogio };

export async function enviarMensagem(db: Db, mensagemId: string, opcoes: OpcoesEnvio): Promise<void> {
  const { canal, relogio } = opcoes;
  const cliente = db.cliente(CTX_SISTEMA);
  const alvo = await cliente.mensagens.findUnique({ where: { id: mensagemId }, select: { conversaId: true } });
  if (!alvo) return;
  const pega = await pegarMensagemPendente(db, { conversaId: alvo.conversaId, relogio });
  if (!pega) return; // outra está enviando: quem terminar enfileira a próxima

  const m = await cliente.mensagens.findUniqueOrThrow({
    where: { id: pega.id },
    include: {
      turn: { select: { trigger: true } },
      conversa: { include: { lead: true, waAccount: true } },
    },
  });
  const validacao = validarEnvio(m.conversa, iniciativa(m.origem, m.turn?.trigger), relogio.agora());
  const resultado: ResultadoEnvio = !validacao.ok
    ? { status: 'falhou', codigoErro: validacao.codigo }
    : await canal
        .enviarTexto({
          mensagemId: m.id,
          phoneNumberId: m.conversa.waAccount.phoneNumberId,
          destino: { telefone: m.conversa.lead.telefone, bsuid: m.conversa.lead.bsuid },
          texto: m.texto ?? '',
        })
        .catch(() => ({ status: 'incerta' }) as const); // sem resposta: não dá para saber se saiu

  // A repetição do erro passageiro entra com a classificação de erros; até lá ele termina em falhou.
  const final: ResultadoFinal =
    resultado.status === 'repetir' ? { status: 'falhou', codigoErro: resultado.codigoErro } : resultado;
  await registrarResultado(db, { mensagemId: m.id, conversaId: m.conversaId, resultado: final, relogio });
}

type ResultadoFinal = Exclude<ResultadoEnvio, { status: 'repetir' }>;

/** Template é sempre iniciativa da Thrust; aviso, fallback e humano respondem ao lead. */
function iniciativa(origem: string, trigger: string | undefined): Iniciativa {
  if (origem === 'template') return 'thrust';
  if (origem === 'agente') return iniciativaDoTrigger(trigger);
  return 'lead';
}

async function registrarResultado(
  db: Db,
  p: { mensagemId: string; conversaId: string; resultado: ResultadoFinal; relogio: Relogio },
): Promise<void> {
  const agora = p.relogio.agora();
  const r = p.resultado;
  await db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    await travarConversa(tx, p.conversaId);
    // Se a lease venceu durante o envio, a manutenção já marcou incerta; o resultado real vale mais.
    await tx.mensagens.updateMany({
      where: { id: p.mensagemId, status: { in: ['enviando', 'incerta'] } },
      data: {
        status: r.status,
        lockedUntil: null,
        ...(r.status === 'enviada' ? { waMessageId: r.waMessageId } : {}),
        ...(r.status === 'falhou' ? { codigoErro: r.codigoErro } : {}),
        updatedAt: agora,
      },
    });
    const proxima = await tx.mensagens.findFirst({
      where: { conversaId: p.conversaId, direcao: 'saida', status: 'pendente' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    if (proxima) await enfileirarEnvio(tx, proxima.id);
  });
}
