// Entrada do turno, antes do agente (spec, "Pipeline de entrada"): gravarMidia baixa a mídia do
// lead para o storage, Transcrição e Visão a transformam em texto, e gravarMensagem completa a
// mensagem. Depois, a Moderation classifica o texto do lead e entrega as categorias ao agente,
// sem bloquear nada.
import {
  gravarMensagem,
  gravarMidia,
  midiasDoTurno,
  textosDoLeadNoTurno,
  type AlvoMidia,
  type Db,
  type MidiaBaixada,
  type Relogio,
  type TurnoEmCurso,
} from '@thrust/domain';

type Opcoes = { signal?: AbortSignal };

export type Armazenamento = {
  gravar(chave: string, bytes: Uint8Array, mime: string | null): Promise<void>;
  ler(chave: string): Promise<Uint8Array>;
};

export type ServicosDeEntrada = {
  /** O canal baixa a mídia pelo número que a recebeu. */
  baixarMidia(alvo: AlvoMidia): Promise<MidiaBaixada>;
  armazenamento: Armazenamento;
  transcrever(bytes: Uint8Array, mime: string | null, opcoes: Opcoes): Promise<string>;
  descreverImagem(bytes: Uint8Array, mime: string | null, opcoes: Opcoes): Promise<string>;
  /** Categorias marcadas pela Moderation. Lista vazia quando nada foi marcado. */
  moderar(texto: string, opcoes: Opcoes): Promise<string[]>;
};

const EXTENSOES: Record<string, string> = {
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/amr': 'amr',
  'audio/wav': 'wav',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** "audio/ogg; codecs=opus" é audio/ogg: o parâmetro do codec não entra no tipo. */
export const tipoDoMime = (mime: string | null): string | null => mime?.split(';')[0]?.trim().toLowerCase() || null;
export const extensaoDoMime = (mime: string | null): string => EXTENSOES[tipoDoMime(mime) ?? ''] ?? 'bin';

/**
 * Lê as mídias do turno que ainda não viraram texto. Qualquer falha lança erro: mídia que não abre
 * não é repetida, e quem chama encerra o turno com o fallback específico.
 */
export async function lerMidiasDoTurno(
  deps: { db: Db; relogio: Relogio; entrada: ServicosDeEntrada },
  turno: TurnoEmCurso,
  opcoes: Opcoes = {},
): Promise<void> {
  const { db, relogio, entrada } = deps;
  for (const midia of await midiasDoTurno(db, turno.turnId)) {
    let bytes: Uint8Array;
    let mime = midia.mime;
    if (midia.storageKey) {
      bytes = await entrada.armazenamento.ler(midia.storageKey);
    } else {
      const baixada = await entrada.baixarMidia({ phoneNumberId: midia.phoneNumberId, waMediaId: midia.waMediaId });
      bytes = baixada.bytes;
      mime = baixada.mime ?? mime;
      if (bytes.length === 0) throw new Error('arquivo vazio');
      const chave = `recebidas/${midia.conversaId}/${midia.id}.${extensaoDoMime(mime)}`;
      await entrada.armazenamento.gravar(chave, bytes, tipoDoMime(mime));
      await gravarMidia(db, turno, { midiaId: midia.id, storageKey: chave, mime, tamanho: bytes.length }, relogio);
    }
    const texto =
      midia.tipo === 'audio'
        ? await entrada.transcrever(bytes, mime, opcoes)
        : await entrada.descreverImagem(bytes, mime, opcoes);
    if (!texto.trim()) throw new Error(midia.tipo === 'audio' ? 'transcrição vazia' : 'descrição vazia');
    await gravarMensagem(db, turno, { midiaId: midia.id, texto }, relogio);
  }
}

/** Categorias da Moderation para o que o lead escreveu no turno. Uma falha dela não segura o turno. */
export async function moderarTurno(
  deps: { db: Db; entrada: ServicosDeEntrada },
  turno: TurnoEmCurso,
  opcoes: Opcoes = {},
): Promise<string[]> {
  const textos = await textosDoLeadNoTurno(deps.db, turno.turnId);
  if (textos.length === 0) return [];
  try {
    return await deps.entrada.moderar(textos.join('\n'), opcoes);
  } catch (erro) {
    if (opcoes.signal?.aborted) throw erro;
    return [];
  }
}
