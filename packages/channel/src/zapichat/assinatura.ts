import { createHmac, timingSafeEqual } from 'node:crypto';

/** Tolerância entre o carimbo da entrega e o nosso relógio, nos dois sentidos. */
const JANELA_S = 300;

/**
 * X-Zapichat-Signature: `t=<segundos>,v1=<hex>`, HMAC-SHA256 de `{t}.{corpo bruto}` com o segredo
 * do webhook. O carimbo entra no que é assinado, e a entrega fora de 5 minutos é recusada, para
 * uma entrega interceptada não ser reenviada depois. A comparação é em tempo constante. Sem
 * segredo, nada é aceito.
 */
export function assinaturaZapichatValida(
  corpo: string,
  cabecalho: string | undefined,
  segredo: string,
  agora: Date,
): boolean {
  if (!segredo || !cabecalho) return false;
  const campos = new Map(
    cabecalho.split(',').map((parte) => {
      const i = parte.indexOf('=');
      return [parte.slice(0, i).trim(), parte.slice(i + 1).trim()] as const;
    }),
  );
  const t = campos.get('t');
  const v1 = campos.get('v1');
  if (!t || !v1 || !/^\d+$/.test(t)) return false;
  if (Math.abs(agora.getTime() / 1000 - Number(t)) > JANELA_S) return false;
  const recebida = Buffer.from(v1, 'hex');
  const esperada = createHmac('sha256', segredo).update(`${t}.${corpo}`).digest();
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}
