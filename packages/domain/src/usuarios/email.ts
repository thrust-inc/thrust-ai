// Porta de e-mail: o DOMAIN diz o que enviar, e o adaptador (pacote email) envia.
export type MensagemEmail = { para: string; assunto: string; texto: string; html: string };

export type ResultadoEmail =
  | { status: 'enviada'; id: string }
  /** Recusa definitiva: repetir não adianta. */
  | { status: 'falhou'; codigoErro: string }
  /** Falha passageira: vale tentar de novo depois. */
  | { status: 'repetir'; codigoErro: string; esperaMinimaMs?: number };

export interface EmailSaida {
  enviar(mensagem: MensagemEmail): Promise<ResultadoEmail>;
}
