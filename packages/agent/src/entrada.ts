// Entrada do turno, antes do agente (spec, "Pipeline de entrada"): gravarMidia baixa a mídia do
// lead para o storage, Transcrição e Visão a transformam em texto, e gravarMensagem completa a
// mensagem. A Moderation classifica o arquivo da imagem e, depois, o texto do lead, e entrega as
// categorias ao agente, sem bloquear nada. O que a imagem marcou fica na mídia, para o CHAT avisar
// a equipe antes de ela abrir o arquivo.
import {
  gravarMensagem,
  gravarMidia,
  gravarModeracaoDaMidia,
  midiasDoTurno,
  moderacaoDasMidiasDoTurno,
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
  /** O mesmo, para o arquivo de uma imagem. */
  moderarImagem(bytes: Uint8Array, mime: string | null, opcoes: Opcoes): Promise<string[]>;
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
/** Onde o arquivo da mídia do lead fica no storage: a mesma chave no turno, na recuperação e na busca. */
export const chaveDaMidiaRecebida = (m: { conversaId: string; id: string }, mime: string | null): string =>
  `recebidas/${m.conversaId}/${m.id}.${extensaoDoMime(mime)}`;

/**
 * Lê as mídias do turno que ainda não viraram texto. Qualquer falha lança erro: mídia que não abre
 * não é repetida, e quem chama encerra o turno com o fallback específico.
 */
export async function lerMidiasDoTurno(
  deps: { db: Db; relogio: Relogio; entrada: ServicosDeEntrada; avisar?: (aviso: string) => void },
  turno: TurnoEmCurso,
  opcoes: Opcoes = {},
): Promise<void> {
  const { db, relogio, entrada, avisar } = deps;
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
      const chave = chaveDaMidiaRecebida(midia, mime);
      await entrada.armazenamento.gravar(chave, bytes, tipoDoMime(mime));
      await gravarMidia(db, turno, { midiaId: midia.id, storageKey: chave, mime, tamanho: bytes.length }, relogio);
    }
    if (midia.tipo === 'imagem' && !midia.moderada) {
      const categorias = await moderarImagem(entrada, bytes, mime, opcoes, (motivo) =>
        avisar?.(`Moderation da imagem falhou: mídia ${midia.id}, turno ${turno.turnId}: ${motivo}`),
      );
      if (categorias) await gravarModeracaoDaMidia(db, turno, { midiaId: midia.id, categorias }, relogio);
    }
    const texto =
      midia.tipo === 'audio'
        ? await entrada.transcrever(bytes, mime, opcoes)
        : await entrada.descreverImagem(bytes, mime, opcoes);
    if (!texto.trim()) throw new Error(midia.tipo === 'audio' ? 'transcrição vazia' : 'descrição vazia');
    await gravarMensagem(db, turno, { midiaId: midia.id, texto }, relogio);
  }
}

/**
 * Uma falha da Moderation não segura o turno: a imagem fica sem resultado, e o CHAT avisa disso.
 * O motivo vai para quem roda o turno, que o põe no log.
 */
async function moderarImagem(
  entrada: ServicosDeEntrada,
  bytes: Uint8Array,
  mime: string | null,
  opcoes: Opcoes,
  aoFalhar: (motivo: string) => void,
): Promise<string[] | null> {
  try {
    return await entrada.moderarImagem(bytes, mime, opcoes);
  } catch (erro) {
    if (opcoes.signal?.aborted) throw erro;
    aoFalhar(erro instanceof Error ? erro.message : String(erro));
    return null;
  }
}

/**
 * Categorias da Moderation para o turno: o que o lead escreveu, com a transcrição e a descrição das
 * mídias, mais o que os arquivos das imagens marcaram. Uma falha dela não segura o turno.
 */
export async function moderarTurno(
  deps: { db: Db; entrada: ServicosDeEntrada },
  turno: TurnoEmCurso,
  opcoes: Opcoes = {},
): Promise<string[]> {
  const dasImagens = await moderacaoDasMidiasDoTurno(deps.db, turno.turnId);
  const textos = await textosDoLeadNoTurno(deps.db, turno.turnId);
  if (textos.length === 0) return dasImagens;
  try {
    const doTexto = await deps.entrada.moderar(textos.join('\n'), opcoes);
    return [...new Set([...doTexto, ...dasImagens])];
  } catch (erro) {
    if (opcoes.signal?.aborted) throw erro;
    return dasImagens;
  }
}
