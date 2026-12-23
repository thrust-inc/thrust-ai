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

const PRODUTO = { select: { tenantId: true, modeloAtendimento: true } } as const;

/**
 * O produto de cada conversa, o que o lead escolheu ou o do anúncio, com a definição do modelo dele.
 * A conversa sem produto fica de fora.
 */
async function produtosDasConversas(
  db: Cliente | Transacao,
  conversaIds: string[],
  modelos: ModelosDeAtendimento,
): Promise<Map<string, { tenantId: string; definicao: DefinicaoModelo | undefined }>> {
  const conversas = await db.conversas.findMany({
    where: { id: { in: conversaIds } },
    select: {
      id: true,
      produtoAtivo: PRODUTO,
      atribuicaoAtiva: { select: { anuncio: { select: { produto: PRODUTO } } } },
    },
  });
  const produtos = new Map<string, { tenantId: string; definicao: DefinicaoModelo | undefined }>();
  for (const c of conversas) {
    const produto = c.produtoAtivo ?? c.atribuicaoAtiva?.anuncio.produto;
    if (!produto) continue;
    const codigo = produto.modeloAtendimento;
    produtos.set(c.id, { tenantId: produto.tenantId, definicao: codigo ? modelos.get(codigo)?.definicao : undefined });
  }
  return produtos;
}

/** O tenant do filtro de produto: nulo para a equipe da plataforma, que vê todos. */
export const tenantDoFiltro = (doProduto: { produto?: { tenantId: string } }) => doProduto.produto?.tenantId ?? null;

/**
 * A última passagem de cada conversa. As conversas são as que quem chama já filtrou pelo acesso do
 * tenant. O acesso é ao lead, e ele pode ter conversa de produto de outro tenant: com `soDoTenant`,
 * só vem a passagem da conversa cujo produto é dele. Os eventos gravados no mesmo instante são da
 * mesma passagem.
 */
export async function passagensDasConversas(
  db: Cliente | Transacao,
  conversaIds: string[],
  modelos: ModelosDeAtendimento,
  soDoTenant: string | null,
): Promise<Map<string, PassagemNoPainel>> {
  if (!conversaIds.length) return new Map();
  const [eventos, produtos] = await Promise.all([
    db.eventos.findMany({
      where: { tipo: 'handoff', entidade: 'Conversas', entidadeId: { in: conversaIds } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { entidadeId: true, dados: true, createdAt: true },
    }),
    produtosDasConversas(db, conversaIds, modelos),
  ]);
  const passagens = new Map<string, PassagemNoPainel>();
  for (const e of eventos) {
    const motivo = (e.dados as { motivo?: unknown } | null)?.motivo;
    if (typeof motivo !== 'string') continue;
    const produto = produtos.get(e.entidadeId);
    if (soDoTenant && produto?.tenantId !== soDoTenant) continue;
    const item = { motivo, descricao: descreverPassagem(produto?.definicao, motivo) };
    const atual = passagens.get(e.entidadeId);
    if (atual && atual.em.getTime() === e.createdAt.getTime()) {
      if (!atual.motivos.some((m) => m.motivo === motivo)) atual.motivos.push(item);
    } else {
      passagens.set(e.entidadeId, { motivos: [item], em: e.createdAt });
    }
  }
  return passagens;
}
