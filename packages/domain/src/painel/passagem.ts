// A última passagem de cada conversa para o especialista, como a equipe a lê: o motivo com a
// descrição que a definição do modelo de atendimento dá a ele. Sai dos Eventos de passagem.
import type { DefinicaoModelo, ModelosDeAtendimento } from '../atendimento/index.ts';
import type { Cliente, Transacao } from '../base/index.ts';

export type PassagemNoPainel = {
  /** Um por motivo: o formulário não aprovado pode trazer mais de um. */
  motivos: { motivo: string; descricao: string }[];
  em: Date;
};

/** Motivos que não estão na definição: o do formulário sem regra própria e os de antes dos modelos. */
const DESCRICAO_PADRAO: Record<string, string> = {
  formulario: 'Não aprovado no formulário',
  pediu_humano: 'Pediu para falar com uma pessoa',
  reclamacao: 'Reclamou do atendimento',
};

/** O que a equipe lê para o motivo. Sem descrição conhecida, o próprio motivo. */
export function descreverPassagem(definicao: DefinicaoModelo | undefined, motivo: string): string {
  return definicao?.passagens.find((p) => p.motivo === motivo)?.descricao ?? DESCRICAO_PADRAO[motivo] ?? motivo;
}

const PRODUTO = { select: { nome: true, modeloAtendimento: true } } as const;

/** A definição do modelo do produto de cada conversa: o que o lead escolheu ou o do anúncio. */
export async function definicoesDasConversas(
  db: Cliente | Transacao,
  conversaIds: string[],
  modelos: ModelosDeAtendimento,
): Promise<Map<string, DefinicaoModelo>> {
  if (!conversaIds.length) return new Map();
  const conversas = await db.conversas.findMany({
    where: { id: { in: conversaIds } },
    select: {
      id: true,
      produtoAtivo: PRODUTO,
      atribuicaoAtiva: { select: { anuncio: { select: { produto: PRODUTO } } } },
    },
  });
  const definicoes = new Map<string, DefinicaoModelo>();
  for (const c of conversas) {
    const codigo = (c.produtoAtivo ?? c.atribuicaoAtiva?.anuncio.produto)?.modeloAtendimento;
    const definicao = codigo ? modelos.get(codigo)?.definicao : undefined;
    if (definicao) definicoes.set(c.id, definicao);
  }
  return definicoes;
}

/**
 * A última passagem de cada conversa. As conversas são as que quem chama já filtrou pelo acesso do
 * tenant. Os eventos gravados no mesmo instante são da mesma passagem.
 */
export async function passagensDasConversas(
  db: Cliente | Transacao,
  conversaIds: string[],
  modelos: ModelosDeAtendimento,
): Promise<Map<string, PassagemNoPainel>> {
  if (!conversaIds.length) return new Map();
  const [eventos, definicoes] = await Promise.all([
    db.eventos.findMany({
      where: { tipo: 'handoff', entidade: 'Conversas', entidadeId: { in: conversaIds } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { entidadeId: true, dados: true, createdAt: true },
    }),
    definicoesDasConversas(db, conversaIds, modelos),
  ]);
  const passagens = new Map<string, PassagemNoPainel>();
  for (const e of eventos) {
    const motivo = (e.dados as { motivo?: unknown } | null)?.motivo;
    if (typeof motivo !== 'string') continue;
    const item = { motivo, descricao: descreverPassagem(definicoes.get(e.entidadeId), motivo) };
    const atual = passagens.get(e.entidadeId);
    if (atual && atual.em.getTime() === e.createdAt.getTime()) {
      if (!atual.motivos.some((m) => m.motivo === motivo)) atual.motivos.push(item);
    } else {
      passagens.set(e.entidadeId, { motivos: [item], em: e.createdAt });
    }
  }
  return passagens;
}
