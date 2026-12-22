// O worker atende o simulador e o número real ao mesmo tempo. A leitura vai para o adaptador que
// reconhece o payload, e o envio segue o número de origem da conversa.
import type { ResultadoEnvio } from '@thrust/domain';
import type { Canal } from './canal.ts';
import { PHONE_NUMBER_ID_SIMULADOR } from './simulador.ts';
import { lerEventosWhatsapp } from './whatsapp/leitura.ts';

const SEM_CANAL: ResultadoEnvio = { status: 'falhou', codigoErro: 'canal_nao_configurado' };

/**
 * `whatsapp` nulo é o worker sem o token da Meta: ele ainda lê o webhook, que pode chegar antes
 * do token, e o envio para um número real termina em falhou, sem sair.
 */
export function criarCanalRoteado(canais: { simulador: Canal; whatsapp: Canal | null }): Canal {
  const { simulador, whatsapp } = canais;
  const doNumero = (phoneNumberId: string) => (phoneNumberId === PHONE_NUMBER_ID_SIMULADOR ? simulador : whatsapp);
  return {
    lerEventos: (payload) => [
      ...simulador.lerEventos(payload),
      ...(whatsapp ? whatsapp.lerEventos(payload) : lerEventosWhatsapp(payload)),
    ],
    enviarTexto: async (envio) => doNumero(envio.phoneNumberId)?.enviarTexto(envio) ?? SEM_CANAL,
    enviarMidia: async (envio) => doNumero(envio.phoneNumberId)?.enviarMidia(envio) ?? SEM_CANAL,
    enviarTemplate: async (envio) => doNumero(envio.phoneNumberId)?.enviarTemplate(envio) ?? SEM_CANAL,
    enviarInterativa: async (envio) => doNumero(envio.phoneNumberId)?.enviarInterativa(envio) ?? SEM_CANAL,
    digitando: async (alvo) => doNumero(alvo.phoneNumberId)?.digitando(alvo),
    async baixarMidia(alvo) {
      const canal = doNumero(alvo.phoneNumberId);
      if (!canal) throw new Error('canal real não configurado: a mídia não pode ser baixada');
      return canal.baixarMidia(alvo);
    },
  };
}
