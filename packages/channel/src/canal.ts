// Interface de canal: a ENTRADA lê eventos por ela e a SAÍDA envia por ela.
// O simulador e o WhatsApp são dois adaptadores; o pipeline não muda quando a Meta entrar.
import type { AlvoDigitando, CanalSaida, EventoCanal } from '@thrust/domain';

export interface Canal extends CanalSaida {
  /** Lê o payload bruto gravado em EventosEntrada. Payload de outro canal devolve []. */
  lerEventos(payload: unknown): EventoCanal[];
  /** Marca a mensagem como lida e mostra "digitando" ao lead. */
  digitando(alvo: AlvoDigitando): Promise<void>;
}
