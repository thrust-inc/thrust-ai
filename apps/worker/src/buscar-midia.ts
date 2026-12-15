// Busca da mídia pedida no painel: o áudio ou a imagem que o turno não guardou, porque o Controle
// pulou o agente, só é baixado da Meta quando a equipe pede. O arquivo vai para a mesma chave que o
// turno usaria, sem transcrição nem descrição: quem pediu vai ouvir ou ver o arquivo.
import { chaveDaMidiaRecebida, tipoDoMime, type Armazenamento } from '@thrust/agent';
import type { AlvoMidia, MidiaBaixada, MidiaSemArquivo } from '@thrust/domain';

export type DependenciasBusca = {
  /** A mídia com busca pedida e ainda sem arquivo. Null quando não há o que buscar. */
  obter(midiaId: string): Promise<MidiaSemArquivo | null>;
  baixar(alvo: AlvoMidia): Promise<MidiaBaixada>;
  /** Null sem o Spaces configurado: não há onde guardar. */
  armazenamento: Pick<Armazenamento, 'gravar'> | null;
  /** Registra o arquivo na mídia. Devolve false se ela já tinha arquivo. */
  registrar(p: { midiaId: string; storageKey: string; mime: string | null; tamanho: number }): Promise<boolean>;
  registrarFalha(midiaId: string): Promise<void>;
};

export type ResultadoBusca = 'salva' | 'ja_salva' | 'nada' | 'falhou';

/**
 * Antes da última tentativa, a falha lança e o Graphile repete com espera crescente. Na última, ela
 * fica na mídia, e o painel mostra que a busca falhou.
 */
export async function buscarMidia(
  deps: DependenciasBusca,
  midiaId: string,
  opcoes: { ultimaTentativa: boolean },
): Promise<ResultadoBusca> {
  const midia = await deps.obter(midiaId);
  if (!midia) return 'nada';
  const { armazenamento } = deps;
  if (!armazenamento) {
    await deps.registrarFalha(midiaId);
    return 'falhou';
  }
  try {
    const baixada = await deps.baixar({ phoneNumberId: midia.phoneNumberId, waMediaId: midia.waMediaId });
    if (baixada.bytes.length === 0) throw new Error('arquivo vazio');
    const mime = baixada.mime ?? midia.mime;
    const chave = chaveDaMidiaRecebida(midia, mime);
    await armazenamento.gravar(chave, baixada.bytes, tipoDoMime(mime));
    const registrou = await deps.registrar({ midiaId, storageKey: chave, mime, tamanho: baixada.bytes.length });
    return registrou ? 'salva' : 'ja_salva';
  } catch (erro) {
    if (!opcoes.ultimaTentativa) throw erro;
    await deps.registrarFalha(midiaId);
    return 'falhou';
  }
}
