import type { Db } from '../base/index.ts';
import { CTX_SISTEMA } from '../base/index.ts';

/** Tamanho máximo de uma mensagem que vai ao modelo. A mensagem é gravada inteira. */
export const LIMITE_CARACTERES_MENSAGEM = 2000;
/** Mensagens do histórico no contexto do turno (A14). */
export const LIMITE_HISTORICO = 40;

export type MensagemHistorico = {
  id: string;
  direcao: 'entrada' | 'saida';
  origem: 'lead' | 'agente' | 'template' | 'fallback' | 'humano' | 'sistema';
  texto: string | null;
  /** Horário do WhatsApp na entrada; horário de criação na saída. */
  data: Date;
  /** Saída incerta ou falhou: o turno seguinte pode repetir o conteúdo. */
  possivelmenteNaoEntregue: boolean;
};

/**
 * Histórico que o turno usa: as últimas mensagens, na ordem do WhatsApp, com o texto cortado
 * no limite e as saídas incerta e falhou marcadas. Mensagens internas ficam de fora.
 */
export async function obterHistoricoConversa(
  db: Db,
  conversaId: string,
  limite = LIMITE_HISTORICO,
): Promise<MensagemHistorico[]> {
  const linhas = await db.cliente(CTX_SISTEMA).mensagens.findMany({
    where: { conversaId, interna: false },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limite,
    select: { id: true, direcao: true, origem: true, texto: true, status: true, dataWhatsapp: true, createdAt: true },
  });
  return linhas
    .map((m) => ({
      id: m.id,
      direcao: m.direcao,
      origem: m.origem,
      texto: m.texto === null ? null : m.texto.slice(0, LIMITE_CARACTERES_MENSAGEM),
      data: m.dataWhatsapp ?? m.createdAt,
      possivelmenteNaoEntregue: m.status === 'incerta' || m.status === 'falhou',
      criadaEm: m.createdAt,
    }))
    .sort((a, b) => a.data.getTime() - b.data.getTime() || a.criadaEm.getTime() - b.criadaEm.getTime())
    .map(({ criadaEm: _, ...m }) => m);
}
