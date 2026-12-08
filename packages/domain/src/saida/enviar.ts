// SAÍDA (task enviarMensagem): uma mensagem por vez por conversa, na ordem de criação. O job
// carrega o id de uma mensagem, mas a SAÍDA sempre pega a pendente mais antiga da conversa; ao
// concluir qualquer envio, enfileira a próxima (A1). O erro passageiro volta para pendente e repete
// depois de uma espera, segurando as seguintes. Ela não grava direto: reporta pelo DOMAIN.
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
      template: { select: { nome: true, idioma: true } },
      conversa: { include: { lead: true, waAccount: true } },
    },
  });
  const destino = { telefone: m.conversa.lead.telefone, bsuid: m.conversa.lead.bsuid };
  const base = { mensagemId: m.id, phoneNumberId: m.conversa.waAccount.phoneNumberId, destino };
  const semResposta = () => ({ status: 'incerta' }) as const; // sem resposta: não dá para saber se saiu
  let resultado: ResultadoEnvio;
  if (m.template) {
    // O template sai fora da janela de 24 h: só o opt-out o segura.
    resultado =
      m.conversa.dataOptOut || m.conversa.dataPedidoOptOut
        ? { status: 'falhou', codigoErro: 'opt_out' }
        : await canal
            .enviarTemplate({
              ...base,
              nome: m.template.nome,
              idioma: m.template.idioma,
              parametros: (m.templateParametros ?? {}) as Record<string, string>,
            })
            .catch(semResposta);
  } else {
    const validacao = validarEnvio(m.conversa, iniciativa(m.origem, m.turn?.trigger), relogio.agora());
    resultado = !validacao.ok
      ? { status: 'falhou', codigoErro: validacao.codigo }
      : await canal.enviarTexto({ ...base, texto: m.texto ?? '' }).catch(semResposta);
  }

  await registrarResultado(db, { mensagemId: m.id, conversaId: m.conversaId, resultado, relogio });
}

/** Tentativas de envio de uma mensagem, contando a primeira (spec, "Regra de reenvio"). */
export const TENTATIVAS_MAXIMAS = 5;

/** Espera antes da repetição n (1ª, 2ª...): 1 s, 4 s, 16 s e 64 s, como a Meta recomenda. */
export function esperaDaRepeticao(n: number, esperaMinimaMs: number): number {
  return Math.max(1000 * 4 ** (n - 1), esperaMinimaMs);
}

/** Template é sempre iniciativa da Thrust; aviso, fallback e humano respondem ao lead. */
function iniciativa(origem: string, trigger: string | undefined): Iniciativa {
  if (origem === 'template') return 'thrust';
  if (origem === 'agente') return iniciativaDoTrigger(trigger);
  return 'lead';
}

async function registrarResultado(
  db: Db,
  p: { mensagemId: string; conversaId: string; resultado: ResultadoEnvio; relogio: Relogio },
): Promise<void> {
  const agora = p.relogio.agora();
  await db.cliente(CTX_SISTEMA).$transaction(async (tx) => {
    await travarConversa(tx, p.conversaId);
    // Se a lease venceu durante o envio, a manutenção já marcou incerta; o resultado real vale mais.
    const atual = await tx.mensagens.findFirst({
      where: { id: p.mensagemId, status: { in: ['enviando', 'incerta'] } },
      select: { tentativas: true },
    });
    if (atual) {
      const r = p.resultado;
      if (r.status === 'repetir' && atual.tentativas + 1 < TENTATIVAS_MAXIMAS) {
        // Volta para pendente e segura as seguintes até a hora da repetição.
        const quando = new Date(agora.getTime() + esperaDaRepeticao(atual.tentativas + 1, r.esperaMinimaMs));
        await tx.mensagens.update({
          where: { id: p.mensagemId },
          data: {
            status: 'pendente',
            lockedUntil: null,
            tentativas: atual.tentativas + 1,
            proximaTentativaEm: quando,
            codigoErro: r.codigoErro,
            updatedAt: agora,
          },
        });
        await enfileirarEnvio(tx, p.mensagemId, quando);
        return;
      }
      await tx.mensagens.update({
        where: { id: p.mensagemId },
        data: {
          // Tentativas esgotadas: o erro passageiro termina em falhou.
          status: r.status === 'repetir' ? 'falhou' : r.status,
          lockedUntil: null,
          proximaTentativaEm: null,
          // O prazo da reconciliação conta de quando a mensagem ficou incerta.
          dataIncerta: r.status === 'incerta' ? agora : null,
          waMessageId: r.status === 'enviada' ? r.waMessageId : undefined,
          codigoErro: r.status === 'falhou' || r.status === 'repetir' ? r.codigoErro : null,
          updatedAt: agora,
        },
      });
    }
    const proxima = await tx.mensagens.findFirst({
      where: { conversaId: p.conversaId, direcao: 'saida', status: 'pendente' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    if (proxima) await enfileirarEnvio(tx, proxima.id);
  });
}
