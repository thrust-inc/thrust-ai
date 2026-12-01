// Nenhuma regra do DOMAIN usa new Date() ou now() direto: o "agora" vem do relógio injetado.
export interface Relogio {
  agora(): Date;
}

export const relogioDoSistema: Relogio = { agora: () => new Date() };

export function relogioFixo(inicio: Date): Relogio & { avancar(ms: number): void } {
  let atual = inicio.getTime();
  return {
    agora: () => new Date(atual),
    avancar: (ms) => {
      atual += ms;
    },
  };
}
