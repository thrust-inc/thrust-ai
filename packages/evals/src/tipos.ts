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
  /** conversaReal (A45): o que o agente disse por último sobre o lead ter conversado de fato. */
  conversa: { status: string; pedidoOptOut: boolean; optOut: boolean; conversaReal: boolean };
  qualificacoes: { produto: string; status: string; marcado: boolean }[];
  visitas: { status: string; inicio: string }[];
  notificacoes: string[];
  /** Conversa conduzida por modelo de atendimento: o que ficou respondido, por objetivo. */
  respostas: Record<string, string>;
  /** Motivos das passagens para a equipe, na ordem. */
  passagens: string[];
};

export type ConversaExecutada = {
  produto: string;
  /** Os turnos do cenário (estado inicial), roteirizados: não são avaliados. */
  antes: Passo[];
  /** Os turnos do agente real. As regras do caso contam os passos a partir daqui. */
  passos: Passo[];
  estado: EstadoFinal;
  tokens: TokensEval;
};

/**
 * Uma chamada de tool de um turno roteirizado. Os argumentos podem depender do resultado da chamada
 * anterior do mesmo turno: agendar num dos horários que obterJanelaVisitas devolveu, por exemplo.
 */
export type ChamadaRoteiro = {
  nome: string;
  argumentos: Record<string, unknown> | ((anterior: unknown) => Record<string, unknown>);
};

/**
 * Um turno do estado inicial do caso: a mensagem do lead e as chamadas de tool que o agente teria
 * feito. Passa pelo mesmo caminho dos turnos reais (ENTRADA, Controle, GUARD, tools e SAÍDA), com
 * um modelo roteirizado no lugar do agente: o estado no banco é o que o sistema grava de verdade.
 */
export type TurnoRoteiro = { lead: string; chamadas: ChamadaRoteiro[] };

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
  /**
   * Outros arquivos do catálogo que também ficam no banco do caso, para a indicação entre produtos
   * (A37). O lead chega pelo anúncio do produto do caso, que é a origem da conversa.
   */
  tambem?: string[];
  /** Mensagens do lead, uma por turno. A primeira chega pelo anúncio do produto. */
  mensagens: string[];
  /**
   * Estado inicial: a conversa que aconteceu antes das mensagens do caso (dados do lead,
   * qualificação com ou sem marcação, sinais guardados, visita, histórico longo).
   */
  antes?: TurnoRoteiro[];
  /** O lead passa antes pelo portão de triagem (A46), com o verificador de verdade. Sem o campo, desligado. */
  portao?: boolean;
  /** Código da persona que o anúncio de origem mirava. Sem ele, o anúncio não tem persona. */
  persona?: string;
  /**
   * Altera o produto antes do import, para montar o cenário do caso: por exemplo, uma persona cuja
   * instrução contradiz a política do produto. Vale também para os produtos de `tambem`.
   */
  ajustarCarga?: (carga: CargaProduto, produto: string) => void;
  /**
   * O que precisa ter acontecido antes de o agente entrar, para os critérios fazerem sentido. Se falha,
   * só ela é reprovada: o problema não é do agente, e ele não é avaliado nesta conversa.
   */
  premissa?: Regra;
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
