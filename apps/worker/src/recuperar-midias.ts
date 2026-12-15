// Recuperação das mídias de lead que ficaram sem arquivo: o turno do agente falhou antes de o áudio ou
// a imagem chegar ao Spaces. O arquivo é baixado de novo na Meta, pelo id da mídia, que vale 7 dias,
// e gravado na mesma chave que o turno usaria. A mensagem e o turno não mudam: a mídia recuperada
// fica guardada, sem transcrição nem descrição.
import { extensaoDoMime, tipoDoMime, type Armazenamento } from '@thrust/agent';
import type { AlvoMidia, MidiaBaixada, MidiaSemArquivo } from '@thrust/domain';

export type DependenciasRecuperacao = {
  listar(): Promise<MidiaSemArquivo[]>;
  baixar(alvo: AlvoMidia): Promise<MidiaBaixada>;
  armazenamento: Pick<Armazenamento, 'gravar'>;
  /** Registra o arquivo na mídia. Devolve false se ela já tinha arquivo. */
  registrar(p: { midiaId: string; storageKey: string; mime: string | null; tamanho: number }): Promise<boolean>;
  log(linha: string): void;
};

export type ResultadoRecuperacao = { encontradas: number; salvas: number; falhas: number; jaSalvas: number };

const motivo = (erro: unknown): string => (erro instanceof Error ? erro.message : String(erro));

/**
 * Sem `aplicar`, só lista o que seria recuperado. Com ele, a falha de download de uma mídia (id
 * vencido, conversa do simulador) é contada e a lista segue. A falha do Spaces interrompe tudo: ela
 * vale para todas as mídias, e insistir só gastaria os downloads.
 */
export async function recuperarMidias(
  deps: DependenciasRecuperacao,
  opcoes: { aplicar: boolean },
): Promise<ResultadoRecuperacao> {
  const midias = await deps.listar();
  const resultado: ResultadoRecuperacao = { encontradas: midias.length, salvas: 0, falhas: 0, jaSalvas: 0 };
  for (const midia of midias) {
    const rotulo = `${midia.tipo} ${midia.id} (conversa ${midia.conversaId}, recebida em ${midia.recebidaEm.toISOString()})`;
    if (!opcoes.aplicar) {
      deps.log(`a recuperar: ${rotulo}`);
      continue;
    }
    let baixada: MidiaBaixada;
    try {
      baixada = await deps.baixar({ phoneNumberId: midia.phoneNumberId, waMediaId: midia.waMediaId });
      if (baixada.bytes.length === 0) throw new Error('arquivo vazio');
    } catch (erro) {
      resultado.falhas++;
      deps.log(`falhou: ${rotulo}: ${motivo(erro)}`);
      continue;
    }
    const mime = baixada.mime ?? midia.mime;
    const chave = `recebidas/${midia.conversaId}/${midia.id}.${extensaoDoMime(mime)}`;
    try {
      await deps.armazenamento.gravar(chave, baixada.bytes, tipoDoMime(mime));
    } catch (erro) {
      throw new Error(`o Spaces não gravou ${chave}, recuperação interrompida: ${motivo(erro)}`, { cause: erro });
    }
    const registrou = await deps.registrar({
      midiaId: midia.id,
      storageKey: chave,
      mime,
      tamanho: baixada.bytes.length,
    });
    if (registrou) {
      resultado.salvas++;
      deps.log(`salva: ${rotulo} em ${chave} (${baixada.bytes.length} bytes)`);
    } else {
      resultado.jaSalvas++;
      deps.log(`já tinha arquivo: ${rotulo}`);
    }
  }
  return resultado;
}
