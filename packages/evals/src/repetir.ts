// Repetição da gravação dos resultados. O banco de resultados é o do staging, alcançado pela rede:
// uma conexão que cai entre duas conversas derrubava a execução inteira, com dezenas de conversas
// já pagas em tokens.

export type OpcoesRepeticao = {
  /** Total de tentativas, contando a primeira. */
  tentativas?: number;
  esperar?: (ms: number) => Promise<void>;
  avisar?: (mensagem: string) => void;
};

const ESPERA_INICIAL_MS = 2000;

export async function comRepeticao<T>(operacao: () => Promise<T>, opcoes: OpcoesRepeticao = {}): Promise<T> {
  const tentativas = opcoes.tentativas ?? 5;
  const esperar = opcoes.esperar ?? ((ms) => new Promise<void>((ok) => setTimeout(ok, ms)));
  const avisar = opcoes.avisar ?? ((m) => console.warn(m));
  for (let n = 1; ; n++) {
    try {
      return await operacao();
    } catch (erro) {
      if (n >= tentativas) throw erro;
      const espera = ESPERA_INICIAL_MS * 3 ** (n - 1);
      const motivo = erro instanceof Error ? erro.message.split('\n').at(-1) : String(erro);
      avisar(
        `  gravação do resultado falhou (tentativa ${n} de ${tentativas}): ${motivo}. Nova tentativa em ${espera / 1000} s.`,
      );
      await esperar(espera);
    }
  }
}
