// Porta de canal: o que o DOMAIN recebe dos adaptadores (simulador, WhatsApp) e o que pede a eles.
// Os adaptadores ficam no pacote channel e implementam estes tipos; o pipeline não muda de um para outro.

export type Remetente = {
  telefone: string | null;
  /** Business-scoped user id: vem quando o usuário adota nome de usuário e o telefone some. */
  bsuid: string | null;
  nomePerfil: string | null;
};

/** Click-to-WhatsApp: o anúncio de origem da mensagem, com o título e o corpo que o lead viu. */
export type Referral = { sourceId: string; ctwaClid?: string; titulo?: string; corpo?: string };

/** Mídia recebida do lead. O arquivo é baixado da Meta pelo `waMediaId`, que vale 7 dias. */
export type TipoMidia = 'audio' | 'imagem' | 'video' | 'documento' | 'figurinha';
export type MidiaRecebida = { tipo: TipoMidia; waMediaId: string; mime: string | null };

export type EventoMensagem = {
  tipo: 'mensagem';
  /** Número da Thrust que recebeu a mensagem. */
  phoneNumberId: string;
  waMessageId: string;
  dataWhatsapp: Date;
  de: Remetente;
  /** Texto, legenda da mídia, rótulo do botão ou a localização por extenso. Vazio quando não há. */
  texto: string;
  midia?: MidiaRecebida;
  /** Mensagem sem conteúdo que o agente consiga ler: cartão de contato ou tipo que o canal não conhece (A9). */
  semLeitura?: 'contato' | 'desconhecido';
  /** O id da opção em que o lead tocou, num botão ou numa lista. O rótulo vem em `texto`. */
  opcaoId?: string;
  referral?: Referral;
};

/** Reação do lead a uma mensagem. É gravada e não gera turno (A9). `emoji` nulo é reação removida. */
export type EventoReacao = {
  tipo: 'reacao';
  phoneNumberId: string;
  waMessageId: string;
  dataWhatsapp: Date;
  de: Remetente;
  alvoWaMessageId: string;
  emoji: string | null;
};

/** Status de entrega de uma mensagem enviada. */
export type EventoStatus = {
  tipo: 'status';
  phoneNumberId: string;
  waMessageId: string;
  status: 'enviada' | 'entregue' | 'lida' | 'falhou';
  data: Date;
  /** Id da linha em Mensagens, devolvido em biz_opaque_callback_data. */
  mensagemId: string | null;
  codigoErro: string | null;
};

/** Erro que o canal avisa fora de uma mensagem (conta, app ou número). */
export type EventoErro = { tipo: 'erro'; phoneNumberId: string; codigo: string; detalhe: string | null };

/** Evento normalizado lido do payload bruto. */
export type EventoCanal = EventoMensagem | EventoReacao | EventoStatus | EventoErro;

export type Destino = { telefone: string | null; bsuid: string | null };

export type EnvioTexto = {
  /** Id da linha em Mensagens; vai em biz_opaque_callback_data para a reconciliação. */
  mensagemId: string;
  phoneNumberId: string;
  destino: Destino;
  texto: string;
};

export type EnvioMidia = {
  mensagemId: string;
  phoneNumberId: string;
  destino: Destino;
  /** Figurinha não é enviada. */
  tipo: Exclude<TipoMidia, 'figurinha'>;
  /** URL pública ou assinada do arquivo, que a Meta baixa. */
  link: string;
  legenda?: string;
  /** Nome mostrado no documento. */
  nomeArquivo?: string;
};

/** Mensagem com opções: até 3 botões de resposta ou uma lista de até 10 itens. */
export type EnvioInterativa = {
  mensagemId: string;
  phoneNumberId: string;
  destino: Destino;
  /** O corpo da mensagem. */
  texto: string;
  formato: 'botoes' | 'lista';
  itens: { id: string; rotulo: string }[];
};

/** Um template como a Meta o lista na conta (WABA). `status` e `categoria` vêm como a Meta manda. */
export type TemplateDaMeta = {
  nome: string;
  idioma: string;
  categoria: string;
  status: string;
  /** Texto do corpo, com as variáveis em {{nome}}. Null quando o template não tem corpo de texto. */
  corpo: string | null;
};

export type EnvioTemplate = {
  mensagemId: string;
  phoneNumberId: string;
  destino: Destino;
  nome: string;
  idioma: string;
  /** Parâmetros nomeados do corpo, na ordem do template. */
  parametros: Record<string, string>;
};

/**
 * `repetir` é erro passageiro: a SAÍDA tenta de novo, depois de pelo menos `esperaMinimaMs`.
 * `incerta` é envio sem resposta: não dá para saber se a mensagem saiu.
 */
export type ResultadoEnvio =
  | { status: 'enviada'; waMessageId: string }
  | { status: 'falhou'; codigoErro: string }
  | { status: 'repetir'; codigoErro: string; esperaMinimaMs: number }
  | { status: 'incerta' };

/** O que a SAÍDA usa do canal. */
export interface CanalSaida {
  enviarTexto(envio: EnvioTexto): Promise<ResultadoEnvio>;
  enviarMidia(envio: EnvioMidia): Promise<ResultadoEnvio>;
  enviarTemplate(envio: EnvioTemplate): Promise<ResultadoEnvio>;
  enviarInterativa(envio: EnvioInterativa): Promise<ResultadoEnvio>;
}

/** Mídia recebida a baixar do canal, pelo número que a recebeu. */
export type AlvoMidia = { phoneNumberId: string; waMediaId: string };
export type MidiaBaixada = { bytes: Uint8Array; mime: string | null };

/** Mensagem do lead que o indicador de digitação marca como lida. */
export type AlvoDigitando = { phoneNumberId: string; waMessageId: string };

/** Um anúncio como a Marketing API o devolve, com os nomes do conjunto e da campanha dele (A41). */
export type AnuncioDaMeta = {
  /** ID do anúncio: é o source_id do referral. */
  id: string;
  nome: string | null;
  conjunto: string | null;
  campanha: string | null;
  /** Texto principal do criativo. */
  texto: string | null;
  cta: string | null;
  /** A mensagem que o WhatsApp deixa pronta para o lead enviar (A46). */
  mensagemPronta: string | null;
};
