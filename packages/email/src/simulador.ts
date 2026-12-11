// E-mail sem provedor. O simulador é só dos testes: guarda a mensagem, para o teste ler o link do
// convite. O worker não o usa. O desligado é o que vale quando o provedor não está configurado:
// recusa o envio e não registra o conteúdo, porque o link do convite é uma credencial.
import type { EmailSaida, MensagemEmail } from '@thrust/domain';

export type EmailSimulador = EmailSaida & { readonly enviados: MensagemEmail[] };

export function criarEmailSimulador(opcoes: { registrar?: (linha: string) => void } = {}): EmailSimulador {
  const enviados: MensagemEmail[] = [];
  return {
    enviados,
    async enviar(mensagem) {
      enviados.push(mensagem);
      opcoes.registrar?.(`e-mail simulado para ${mensagem.para}: ${mensagem.assunto}\n${mensagem.texto}`);
      return { status: 'enviada', id: `sim.${crypto.randomUUID()}` };
    },
  };
}

export function criarEmailDesligado(): EmailSaida {
  return {
    async enviar() {
      return { status: 'falhou', codigoErro: 'email_desligado' };
    },
  };
}
