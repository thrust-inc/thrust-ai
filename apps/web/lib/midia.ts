import { criarArmazenamentoSpaces, lerConfigSpaces, type ArmazenamentoSpaces } from '@thrust/storage';

/** O navegador carrega o arquivo logo depois de receber o endereço: 5 minutos sobram. */
export const VALIDADE_URL_MIDIA_S = 300;

// Um cliente por processo, como o Db. Sem a chave e o segredo do Spaces, o painel não abre mídia.
const global = globalThis as unknown as { __thrustMidia?: ArmazenamentoSpaces | null };

export function armazenamentoDeMidia(): ArmazenamentoSpaces | null {
  if (global.__thrustMidia === undefined) {
    const config = lerConfigSpaces(process.env);
    global.__thrustMidia = config ? criarArmazenamentoSpaces(config) : null;
  }
  return global.__thrustMidia;
}
