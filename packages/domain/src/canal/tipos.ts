// Porta de canal: o que o DOMAIN recebe dos adaptadores (simulador, WhatsApp) e o que pede a eles.
// Os adaptadores ficam no pacote channel e implementam estes tipos; o pipeline não muda com a Meta.

export type Remetente = {
  telefone: string | null;
  /** Business-scoped user id: vem quando o usuário adota nome de usuário e o telefone some. */
  bsuid: string | null;
  nomePerfil: string | null;
};

/** Click-to-WhatsApp: o anúncio de origem da mensagem. */
export type Referral = { sourceId: string; ctwaClid?: string };

export type EventoMensagem = {
  tipo: 'mensagem';
  /** Número da Thrust que recebeu a mensagem. */
  phoneNumberId: string;
  waMessageId: string;
  dataWhatsapp: Date;
  de: Remetente;
  texto: string;
  referral?: Referral;
};

/** Evento normalizado lido do payload bruto. Os status de entrega entram na etapa 4. */
export type EventoCanal = EventoMensagem;

export type Destino = { telefone: string | null; bsuid: string | null };

export type EnvioTexto = {
  /** Id da linha em Mensagens; vai em biz_opaque_callback_data para a reconciliação. */
  mensagemId: string;
  phoneNumberId: string;
  destino: Destino;
  texto: string;
};

export type ResultadoEnvio =
  { status: 'enviada'; waMessageId: string } | { status: 'falhou'; codigoErro: string } | { status: 'incerta' };

/** O que a SAÍDA usa do canal. */
export interface CanalSaida {
  enviarTexto(envio: EnvioTexto): Promise<ResultadoEnvio>;
}

/** Mensagem do lead que o indicador de digitação marca como lida. */
export type AlvoDigitando = { phoneNumberId: string; waMessageId: string };
