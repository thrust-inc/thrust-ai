import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * X-Hub-Signature-256 da Meta: HMAC-SHA256 do corpo bruto com o app secret, em hex.
 * A comparação é em tempo constante. Sem app secret, nada é aceito.
 */
export function assinaturaMetaValida(corpo: string, cabecalho: string | undefined, appSecret: string): boolean {
  if (!appSecret || !cabecalho?.startsWith('sha256=')) return false;
  const recebida = Buffer.from(cabecalho.slice('sha256='.length), 'hex');
  const esperada = createHmac('sha256', appSecret).update(corpo).digest();
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}
