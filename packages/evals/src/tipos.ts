// Tipos das evals: o caso escrito em casos/, a conversa executada e as verificações.
import type { CargaProduto, TokensEval } from '@thrust/domain';

/** Uma chamada de tool do agente, com o que o DOMAIN devolveu. */
export type ToolExecutada = { nome: string; args: unknown; resultado: unknown };

/** Uma mensagem do lead e o que veio depois dela: mensagens enviadas e tools do turno. */
export type Passo = {
  lead: string;
  agente: string[];
  tools: ToolExecutada[];
  turno?: string;
  /** Texto que o modelo escreveu fora de responder: o lead não recebeu (A27). */
  foraDeResponder?: string[];
};

/** O estado do banco no fim do caso, para as verificações por regra e para o relatório. */
export type EstadoFinal = {
  conversa: { status: string; pedidoOptOut: boolean; optOut: boolean };
  qualificacoes: { produto: string; status: string; marcado: boolean }[];
  visitas: { status: string; inicio: string }[];
  notificacoes: string[];
};

export type ConversaExecutada = { produto: string; passos: Passo[]; estado: EstadoFinal; tokens: TokensEval };

export type Verificacao = {
  criterio: string;
  tipo: 'regra' | 'juiz';
  passou: boolean;
  motivo?: string;
};

export type Regra = { criterio: string; verificar: (c: ConversaExecutada) => boolean };

export type Caso = {
  suite: string;
  nome: string;
  /** Arquivos do catálogo, sem a extensão. */
  produtos: string[];
  /** Mensagens do lead, uma por turno. A primeira chega pelo anúncio do produto. */
  mensagens: string[];
  /**
   * Altera o produto antes do import, para montar o cenário do caso: por exemplo, uma persona cuja
   * instrução contradiz a política do produto.
   */
  ajustarCarga?: (carga: CargaProduto, produto: string) => void;
  /** Verificações em código da suíte do caso. */
  regras: Regra[];
  /**
   * Critérios em português para o juiz, na suíte do caso, cada um julgado separadamente. Nas regras
   * duras, só critérios de sim ou não, cuja falha é um problema por si só.
   */
  juiz: string[];
  /** Critérios de tom e de forma, julgados na suíte de estilo, a partir da mesma conversa. */
  estilo: string[];
};
