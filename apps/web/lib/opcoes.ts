// Mensagem com botões ou lista, no chat do painel e no simulador: o que o rodapé diz e quais
// opções ainda dá para tocar.
import type { OpcoesEnviadas } from '@thrust/domain';

export type MensagemComOpcoes = {
  id: string;
  direcao: 'entrada' | 'saida';
  opcoes: OpcoesEnviadas | null;
  opcaoId: string | null;
  /** Marcador do painel, que não foi ao lead. */
  interna?: boolean;
};

/** "3 botões" ou "lista de 5", para o rodapé da mensagem enviada. */
export function resumoDasOpcoes(opcoes: OpcoesEnviadas): string {
  const n = opcoes.itens.length;
  if (opcoes.formato === 'lista') return `lista de ${n}`;
  return n === 1 ? '1 botão' : `${n} botões`;
}

const enviadas = (mensagens: MensagemComOpcoes[], ate: number) =>
  mensagens.slice(0, ate).filter((m) => m.direcao === 'saida' && !m.interna);

/**
 * Como o lead respondeu, para o rodapé da mensagem dele: tocou numa opção, ou escreveu quando a
 * última mensagem enviada tinha opções. Nulo nas demais mensagens.
 */
export function comoRespondeu(mensagens: MensagemComOpcoes[], indice: number): string | null {
  const m = mensagens[indice];
  if (!m || m.direcao !== 'entrada') return null;
  const antes = enviadas(mensagens, indice);
  if (m.opcaoId) {
    const origem = antes.findLast((a) => a.opcoes?.itens.some((i) => i.id === m.opcaoId));
    return origem?.opcoes?.formato === 'lista' ? 'tocou na lista' : 'tocou no botão';
  }
  return antes.at(-1)?.opcoes ? 'escreveu' : null;
}

/** O id da mensagem cujas opções ainda dá para tocar: a última enviada, enquanto o lead não respondeu. */
export function opcoesAtivas(mensagens: MensagemComOpcoes[]): string | null {
  const ultima = mensagens.findLast((m) => !m.interna);
  return ultima?.direcao === 'saida' && ultima.opcoes ? ultima.id : null;
}
