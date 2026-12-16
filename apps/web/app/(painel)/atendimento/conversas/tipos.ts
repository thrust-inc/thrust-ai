// O que a tela do CHAT recebe: os tipos do DOMAIN com as datas em texto ISO, que é como
// elas chegam pelo JSON da API e pelas props do servidor.
import type { ConversaAberta, ConversaNaLista, EstadoTriagem, LeadDaConversa } from '@thrust/domain';

type ComoJson<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? ComoJson<U>[]
    : T extends object
      ? { [K in keyof T]: ComoJson<T[K]> }
      : T;

export type ConversaDaLista = ComoJson<ConversaNaLista>;
export type ConversaDaTela = ComoJson<ConversaAberta>;
export type MensagemDaTela = ConversaDaTela['mensagens'][number];
export type LeadDaTela = ComoJson<LeadDaConversa>;

/** A lista de uma aba. Só a da Triagem vem em páginas. */
export type ListaDaAba = {
  conversas: ConversaDaLista[];
  pagina?: number;
  paginas?: number;
  total?: number;
  contagem?: Record<EstadoTriagem, number>;
};

/** Do servidor para o componente de cliente: as datas viram texto, como na API. */
export function comoJson<T>(valor: T): ComoJson<T> {
  return JSON.parse(JSON.stringify(valor)) as ComoJson<T>;
}
