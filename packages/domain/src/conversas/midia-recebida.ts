// Mídia recebida do lead (spec, "Funções do Controle"). A ENTRADA grava a mensagem com um marcador
// do que chegou. No início do turno, gravarMidia registra o arquivo baixado para o Spaces, e
// gravarMensagem completa a mensagem com o texto da transcrição ou da visão, já limpo de CPF e cartão.
import { CTX_SISTEMA, type Db, type Relogio } from '../base/index.ts';
import type { EventoMensagem } from '../canal/index.ts';
import { limparDadosSensiveis } from '../limpeza/index.ts';
import { comoDono, type TurnoEmCurso } from '../turnos/index.ts';

const MARCADOR_MIDIA = {
  audio: '[o lead enviou um áudio]',
  imagem: '[o lead enviou uma imagem]',
  video: '[o lead enviou um vídeo]',
  documento: '[o lead enviou um documento]',
  figurinha: '[o lead enviou uma figurinha]',
} as const;

const MARCADOR_SEM_LEITURA = {
  contato: '[o lead enviou um contato]',
  desconhecido: '[o lead enviou uma mensagem de um tipo que não dá para ler por aqui]',
} as const;

/**
 * O que o agente lê da mensagem: o texto, ou um marcador do que chegou, seguido da legenda (A9).
 * A transcrição do áudio e a descrição da imagem substituem o marcador quando a mídia é lida.
 */
export function textoParaOAgente(e: Pick<EventoMensagem, 'texto' | 'midia' | 'semLeitura'>): string {
  const marcador = e.midia ? MARCADOR_MIDIA[e.midia.tipo] : e.semLeitura ? MARCADOR_SEM_LEITURA[e.semLeitura] : null;
  return [marcador, e.texto].filter(Boolean).join(' ');
}

/** Só áudio e imagem são lidos. Vídeo, documento e figurinha ficam no marcador (A9). */
const TIPOS_LIDOS = ['audio', 'imagem'] as const;
export type MidiaALer = {
  id: string;
  tipo: (typeof TIPOS_LIDOS)[number];
  mime: string | null;
  waMediaId: string;
  /** Preenchida se o arquivo já foi baixado numa tentativa anterior do turno. */
  storageKey: string | null;
  /** O arquivo já passou pela Moderation numa tentativa anterior do turno. */
  moderada: boolean;
  conversaId: string;
  /** Número que recebeu a mídia: é por ele que o canal a baixa. */
  phoneNumberId: string;
};

/** Mídias das mensagens do turno que ainda não viraram texto, na ordem em que chegaram. */
export async function midiasDoTurno(db: Db, turnId: string): Promise<MidiaALer[]> {
  const linhas = await db.cliente(CTX_SISTEMA).midias.findMany({
    where: {
      direcao: 'recebida',
      tipo: { in: [...TIPOS_LIDOS] },
      descricao: null,
      waMediaId: { not: null },
      mensagem: { turnId },
    },
    include: { mensagem: { select: { createdAt: true, conversa: { select: { id: true, waAccount: true } } } } },
  });
  return linhas
    .sort((a, b) => a.mensagem!.createdAt.getTime() - b.mensagem!.createdAt.getTime() || a.id.localeCompare(b.id))
    .map((m) => ({
      id: m.id,
      tipo: m.tipo as MidiaALer['tipo'],
      mime: m.mime,
      waMediaId: m.waMediaId!,
      storageKey: m.storageKey,
      moderada: m.moderadaEm !== null,
      conversaId: m.mensagem!.conversa.id,
      phoneNumberId: m.mensagem!.conversa.waAccount.phoneNumberId,
    }));
}

/** gravarMidia: registra onde o arquivo baixado ficou, antes de a URL da Meta expirar. */
export async function gravarMidia(
  db: Db,
  turno: TurnoEmCurso,
  p: { midiaId: string; storageKey: string; mime: string | null; tamanho: number },
  relogio: Relogio,
): Promise<void> {
  await comoDono(db, turno, relogio, async (tx, _turn, agora) => {
    await tx.midias.update({
      where: { id: p.midiaId },
      data: { storageKey: p.storageKey, tamanho: p.tamanho, ...(p.mime ? { mime: p.mime } : {}), updatedAt: agora },
    });
  });
}

/** Mídia do lead que devia estar no Spaces e não está: o turno dela acabou sem gravar o arquivo. */
export type MidiaSemArquivo = Pick<MidiaALer, 'id' | 'tipo' | 'mime' | 'waMediaId' | 'conversaId' | 'phoneNumberId'> & {
  recebidaEm: Date;
};

/**
 * Áudios e imagens recebidos que ficaram sem arquivo, da mais antiga para a mais nova: é a que
 * perde primeiro o id na Meta. Só entram os de turno já encerrado, para a recuperação não baixar
 * o mesmo arquivo que um turno em curso. O turno em ok fica de fora: com o agente, ele gravou o
 * arquivo, e sem arquivo é o que o Controle pulou, cuja mídia a equipe busca no painel se quiser.
 */
export async function midiasSemArquivo(db: Db): Promise<MidiaSemArquivo[]> {
  const linhas = await db.cliente(CTX_SISTEMA).midias.findMany({
    where: {
      direcao: 'recebida',
      tipo: { in: [...TIPOS_LIDOS] },
      storageKey: null,
      waMediaId: { not: null },
      mensagem: { turn: { status: { in: ['falhou', 'substituido'] } } },
    },
    include: { mensagem: { select: { conversa: { select: { id: true, waAccount: true } } } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return linhas.map((m) => ({
    id: m.id,
    tipo: m.tipo as MidiaSemArquivo['tipo'],
    mime: m.mime,
    waMediaId: m.waMediaId!,
    conversaId: m.mensagem!.conversa.id,
    phoneNumberId: m.mensagem!.conversa.waAccount.phoneNumberId,
    recebidaEm: m.createdAt,
  }));
}

/** O id da mídia na Meta vale 7 dias: depois disso, o arquivo que não foi guardado se perdeu. */
export const VALIDADE_MIDIA_META_MS = 7 * 24 * 3600_000;
/** Busca pedida que não respondeu nesse prazo conta como falha, e a equipe pode pedir de novo. */
export const PRAZO_BUSCA_MIDIA_MS = 2 * 60_000;

/**
 * Onde está a busca do arquivo de um áudio ou imagem do lead que o turno não guardou. Null quando
 * não há o que buscar: o arquivo está guardado, ou a mídia não é das que se guardam.
 */
export type EstadoBuscaMidia = 'buscar' | 'buscando' | 'falhou' | 'expirada';

export function estadoDaBusca(
  m: {
    direcao: string;
    tipo: string;
    storageKey: string | null;
    waMediaId: string | null;
    createdAt: Date;
    buscaPedidaEm: Date | null;
    buscaFalhouEm: Date | null;
  },
  agora: Date,
): EstadoBuscaMidia | null {
  if (m.storageKey || !m.waMediaId || m.direcao !== 'recebida') return null;
  if (!(TIPOS_LIDOS as readonly string[]).includes(m.tipo)) return null;
  const pedida = m.buscaPedidaEm;
  const falhou = pedida !== null && m.buscaFalhouEm !== null && m.buscaFalhouEm >= pedida;
  if (pedida && !falhou && agora.getTime() - pedida.getTime() <= PRAZO_BUSCA_MIDIA_MS) return 'buscando';
  if (agora.getTime() - m.createdAt.getTime() > VALIDADE_MIDIA_META_MS) return 'expirada';
  return pedida ? 'falhou' : 'buscar';
}

/** A mídia cuja busca a equipe pediu e que segue sem arquivo, com o que o worker usa para baixá-la. */
export async function midiaABuscar(db: Db, midiaId: string): Promise<MidiaSemArquivo | null> {
  const m = await db.cliente(CTX_SISTEMA).midias.findFirst({
    where: {
      id: midiaId,
      direcao: 'recebida',
      tipo: { in: [...TIPOS_LIDOS] },
      storageKey: null,
      waMediaId: { not: null },
      buscaPedidaEm: { not: null },
    },
    include: { mensagem: { select: { conversa: { select: { id: true, waAccount: true } } } } },
  });
  if (!m?.mensagem) return null;
  return {
    id: m.id,
    tipo: m.tipo as MidiaSemArquivo['tipo'],
    mime: m.mime,
    waMediaId: m.waMediaId!,
    conversaId: m.mensagem.conversa.id,
    phoneNumberId: m.mensagem.conversa.waAccount.phoneNumberId,
    recebidaEm: m.createdAt,
  };
}

/** A busca pedida não trouxe o arquivo: o painel mostra a falha, e a equipe pode pedir de novo. */
export async function registrarFalhaDaBusca(db: Db, midiaId: string, relogio: Relogio): Promise<void> {
  const agora = relogio.agora();
  await db.cliente(CTX_SISTEMA).midias.updateMany({
    where: { id: midiaId, storageKey: null },
    data: { buscaFalhouEm: agora, updatedAt: agora },
  });
}

/**
 * Registra o arquivo de uma mídia recuperada depois do turno, pelo script ou pela busca pedida no
 * painel. Só a mídia que segue sem arquivo é
 * alterada: devolve false quando outra gravação chegou antes. A mensagem e o turno ficam como estão.
 */
export async function gravarMidiaRecuperada(
  db: Db,
  p: { midiaId: string; storageKey: string; mime: string | null; tamanho: number },
  relogio: Relogio,
): Promise<boolean> {
  const { count } = await db.cliente(CTX_SISTEMA).midias.updateMany({
    where: { id: p.midiaId, direcao: 'recebida', storageKey: null },
    data: {
      storageKey: p.storageKey,
      tamanho: p.tamanho,
      ...(p.mime ? { mime: p.mime } : {}),
      updatedAt: relogio.agora(),
    },
  });
  return count === 1;
}

/**
 * Registra o que a Moderation marcou no arquivo da imagem. Lista vazia é imagem classificada sem
 * nenhuma categoria. O CHAT usa o resultado para avisar a equipe antes de ela abrir o arquivo.
 */
export async function gravarModeracaoDaMidia(
  db: Db,
  turno: TurnoEmCurso,
  p: { midiaId: string; categorias: string[] },
  relogio: Relogio,
): Promise<void> {
  await comoDono(db, turno, relogio, async (tx, _turn, agora) => {
    await tx.midias.update({
      where: { id: p.midiaId },
      data: { moderacao: p.categorias, moderadaEm: agora, updatedAt: agora },
    });
  });
}

/** As categorias que a Moderation marcou nas imagens do turno, sem repetição. */
export async function moderacaoDasMidiasDoTurno(db: Db, turnId: string): Promise<string[]> {
  const midias = await db.cliente(CTX_SISTEMA).midias.findMany({
    where: { direcao: 'recebida', moderadaEm: { not: null }, mensagem: { turnId } },
    select: { moderacao: true },
  });
  return [...new Set(midias.flatMap((m) => m.moderacao))].sort();
}

/**
 * gravarMensagem: completa a mensagem do lead com o texto que veio da transcrição ou da visão.
 * No áudio, o texto é o que o lead disse. Na imagem, é a descrição, e a legenda dele é mantida.
 */
export async function gravarMensagem(
  db: Db,
  turno: TurnoEmCurso,
  p: { midiaId: string; texto: string },
  relogio: Relogio,
): Promise<void> {
  await comoDono(db, turno, relogio, async (tx, _turn, agora) => {
    const midia = await tx.midias.findUniqueOrThrow({
      where: { id: p.midiaId },
      include: { mensagem: { select: { id: true, texto: true } } },
    });
    if (!midia.mensagem) throw new Error(`mídia ${p.midiaId} sem mensagem`);
    const lido = limparDadosSensiveis(p.texto.trim());
    const marcador = MARCADOR_MIDIA[midia.tipo as keyof typeof MARCADOR_MIDIA];
    const atual = midia.mensagem.texto ?? '';
    const legenda = (atual.startsWith(marcador) ? atual.slice(marcador.length) : atual).trim();
    const texto =
      midia.tipo === 'audio'
        ? `[áudio do lead] ${lido}`
        : [`[imagem do lead: ${lido}]`, legenda].filter(Boolean).join(' ');
    await tx.midias.update({ where: { id: midia.id }, data: { descricao: lido, updatedAt: agora } });
    await tx.mensagens.update({ where: { id: midia.mensagem.id }, data: { texto, updatedAt: agora } });
  });
}

/** Os textos das mensagens do lead neste turno, na ordem: é o que a Moderation classifica. */
export async function textosDoLeadNoTurno(db: Db, turnId: string): Promise<string[]> {
  const mensagens = await db.cliente(CTX_SISTEMA).mensagens.findMany({
    where: { turnId, direcao: 'entrada', origem: 'lead' },
    orderBy: [{ dataWhatsapp: 'asc' }, { createdAt: 'asc' }],
    select: { texto: true },
  });
  return mensagens.map((m) => m.texto ?? '').filter(Boolean);
}
